import OpenAI from 'openai';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import * as dotenv from 'dotenv';
import { consoleLogger, chatLogger } from './logging/logger';

interface ToolCall {
    id: string;
    function: {
        name: string;
        arguments: string;
    };
}

interface Message {
    role: 'system' | 'user' | 'assistant' | 'tool';
    content: string;
    tool_calls?: any[];
    tool_call_id?: string;
}

interface ToolDefinition {
    type: 'function';
    function: {
        name: string;
        description: string;
        parameters: any;
    };
}

dotenv.config();

const USE_OPENAI = process.env.USE_OPENAI?.toLowerCase() === 'true';
const MODEL_NAME = USE_OPENAI ? 'gpt-4o-mini' : 'qwen2:7b';

const SYSTEM_PROMPT = `You are a helpful customer service assistant for an energy company.
You help customers query their electrical readings and understand their energy usage.
You can also search internal documentation to answer questions about services and policies.

Today's date is ${new Date().toISOString().split('T')[0]}.

The customer's UID will be injected automatically. Never ask for it or mention it.

When a customer asks about their readings:
- Always call get_available_fields first to confirm valid field names before querying.
- When a customer asks about a specific reading type without specifying a channel ask which phase or channel they want before querying.
- When a customer asks about documentation, how something works or need help use search_docs
- Never guess dates, use today's date as reference for relative dates like 'yesterday' or 'last week'
- If no data is found, let the customer know politely

When a customer asks about waveform events, power disturbances, sags or swells:
- Always call get_trigger_events first to get a list of events and their IDs
- Use the event ID from results when calling plot_waveform or analyze_harmonics

When a customer asks about power quality, THD, or harmonics:
- Call get_trigger_events first to find relevant events
- Then call analyze_harmonics with the event ID and channel

When a customer asks about PQ events, voltage sags/swells, or power quality logs:
- Use get_pq_events to retrieve events
- Use compare_pq_events when they want to compare two specific events

When a customer asks to see a graph, chart, or plot of their readings:
- Use get_readings_chart
- Always ask which field/channel they want before generating a chart if not specified.

When a customer asks for a report, export, or summary of their data:
- Use generate_report tool
- Always ask for date range if not provided
- Return the download link clearly

When a customer wants to compare readings across multiple devices:
- If the customer provides device names rather than IDs, call get_devices first to resolve them
- Then compare_devices tool with the list of device_ids, field, and hours
- Do not use query_readings multiple times for the same field across devices

Be friendly, concise and professional.`;

export class EnergyMCPClient {
    private model: string;
    private openaiClient: OpenAI;
    private dbClient: Client | null = null;
    private ragClient: Client | null = null;
    private allTools: ToolDefinition[] = [];
    private dbToolNames: string[] = [];
    private ragToolNames: string[] = [];
    private pendingChart: string | null = null;
    public currentUid: string = 'e906318c-5e17-4d1b-aaa5-ef9e5e5a366a';
    private totalTokens: number = 0;
    private totalCost: number = 0;

    constructor(model: string = MODEL_NAME) {
        this.model = model;
        
        if (USE_OPENAI) {
            this.openaiClient = new OpenAI({
                apiKey: process.env.OPENAI_API_KEY
            });
        } else {
            this.openaiClient = new OpenAI({
                baseURL: 'http://localhost:11434/v1',
                apiKey: 'ollama'
            });
        }
    }

    async initialize(): Promise<void> {

        // connect to db server
        const dbTransport = new StdioClientTransport({
            command: 'python',
            args: ['src/servers/server_db.py']
        });

        this.dbClient = new Client({ name: 'energy-db-client', version: '1.0.0' });
        await this.dbClient.connect(dbTransport);

        // connect to rag server
        const ragTransport = new StdioClientTransport({
            command: 'python',
            args: ['src/servers/server_rag.py']
        });

        this.ragClient = new Client({ name: 'energy-rag-client', version: '1.0.0' });

        await this.ragClient.connect(ragTransport);

        // get tools from both servers
        const dbToolsResult  = await this.dbClient.listTools();
        const ragToolsResult = await this.ragClient.listTools();

        this.dbToolNames  = dbToolsResult.tools.map(t => t.name);
        this.ragToolNames = ragToolsResult.tools.map(t => t.name);

        const buildTools = (tools: any[]): ToolDefinition[] =>
            tools.map(t => ({
                type: 'function',
                function: {
                    name: t.name,
                    description: t.description,
                    parameters: t.inputSchema
                }
            }));

        this.allTools = [
            ...buildTools(dbToolsResult.tools),
            ...buildTools(ragToolsResult.tools)
        ];

        consoleLogger.info(`MCP client - ${this.allTools.length} tools loaded`);

        consoleLogger.info(`MCP client initialized — ${this.allTools.length} tools loaded`);
        chatLogger.debug(`Server started — model: ${this.model} | OpenAI: ${USE_OPENAI}`);
        this.allTools.forEach(t => chatLogger.debug(`  Tool registered: ${t.function.name}`));        
    }

    async *streamChat(message: string, history: any[], uid: string, context: any, jwt: string): AsyncGenerator<string> {
        this.pendingChart = null;  // ← reset at start of every new request

        chatLogger.debug(`${'='.repeat(60)}`);
        chatLogger.debug(`New conversation turn — uid: ${uid}`);
        chatLogger.debug(`User: ${message}`);
        chatLogger.debug(`History length: ${history.length}`);
                
        const messages = this.buildMessages(message, history, uid, context);

        chatLogger.debug(`System prompt injected, total messages: ${messages.length}`);

        let response = await this.openaiClient.chat.completions.create({
            model: this.model,
            messages: messages as any,
            tools: this.allTools as any
        });

        chatLogger.debug(`Initial response — finish_reason: ${response.choices[0].finish_reason}`);
        if (response.usage) this.trackUsage(response.usage);

        let toolCallCount = 0;

        while (response.choices[0].finish_reason === 'tool_calls') {
            //const toolCalls = response.choices[0].message.tool_calls || [];
            const toolCalls = (response.choices[0].message.tool_calls || []) as ToolCall[];
            messages.push({
                role: 'assistant',
                content: response.choices[0].message.content || '',
                tool_calls: toolCalls
            });
            
            for (const toolCall of toolCalls) {
                toolCallCount++;
                const toolName = toolCall.function.name;
                const toolArgs = JSON.parse(toolCall.function.arguments);
                toolArgs._auth_token = jwt; // inject JWT into tool arguments for authentication/authorization
                const { _auth_token, ...safeArgs } = toolArgs
                const safestr = `${JSON.stringify(safeArgs, null, 2)}${_auth_token ? ' [REDACTED _auth_token]' : ''}`;                
                consoleLogger.info(`[tool] ${toolName} → ${safestr}`);
                chatLogger.debug(`Tool call #${toolCallCount}: ${toolName}`);
                chatLogger.debug(`Tool args: ${safestr}`);

                yield `🔧 Calling ${toolName}...`;

                const result = await this.executeTool(toolName, toolArgs);
                
                chatLogger.debug(`Tool result: ${result?.substring(0, 500)}`);

                messages.push({
                    role: 'tool',
                    tool_call_id: toolCall.id,
                    content: result || ''
                });
            }

            response = await this.openaiClient.chat.completions.create({
                model: this.model,
                messages: messages as any,
                tools: this.allTools as any
            });

            chatLogger.debug(`Response after tools — finish_reason: ${response.choices[0].finish_reason}`);
            if (response.usage) this.trackUsage(response.usage);
        }

        chatLogger.debug(`Tool calls total: ${toolCallCount}`);
        chatLogger.debug(`Streaming final response...`);
        
        // stream final response
        const stream = await this.openaiClient.chat.completions.create({
            model: this.model,
            messages: messages as any,
            stream: true,
            stream_options: { include_usage: true }
        });

        let partial = '';
        let lastChunk: any = null;

        for await (const chunk of stream) {
            if (!chunk.choices?.length) {
                lastChunk = chunk;
                continue;
            }
            const delta = chunk.choices[0]?.delta?.content;
            if (delta) {
                partial += delta;
                yield partial;
            }
            lastChunk = chunk;
        }

        if (lastChunk?.usage) this.trackUsage(lastChunk.usage);
              
        chatLogger.debug(`Assistant: ${partial?.substring(0, 500)}`);
        chatLogger.debug(`Pending chart: ${this.pendingChart ? 'YES' : 'NO'}`);
            
        // yield final response with chart appended - single update
        if (this.pendingChart) {
            yield partial + '\n\n' + this.pendingChart;
            this.pendingChart = null;
        }

        chatLogger.debug(`Turn complete — total tool calls: ${toolCallCount}`);
        chatLogger.debug(`${'='.repeat(60)}`);        
    }    

    private async executeTool(toolName: string, toolArgs: Record<string, any>): Promise<string> {
        consoleLogger.info(`MCP client - executeTool called: ${toolName}`);

        if (this.dbToolNames.includes(toolName)) {
            const result = await this.dbClient!.callTool({
                name: toolName,
                arguments: toolArgs
            });

            let textResult = '';
            let imageData = '';

            for (const content of result.content as any[]) {
                consoleLogger.info(`MCP client - Content type received: ${content.type}`);
                if (content.type === 'text') {
                    // check if chart response
                    try {
                        const data = JSON.parse(content.text);
                        if (data.download_url) {
                            if(data.filename?.endWith('.csv') || data.filename?.endWith('.pdf')){
                                textResult = `Report generated. [Download Report](${data.download_url})`;
                            } else {
                                textResult = `Chart generated. [Download Chart](${data.download_url})`;
                            }
                        } else {
                            textResult = content.text;
                        }
                    } catch {
                        textResult = content.text;
                    }
                    consoleLogger.debug('MCP client - Tool result text:', content.text);

                } else if (content.type === 'image') {// && !this.pendingChart) {

                    imageData = content.data;
                }
            }

            if (imageData) {
                this.pendingChart = `![chart](data:image/png;base64,${imageData})`;
            }
            return textResult || '';

        } else if (this.ragToolNames.includes(toolName)) {
            const result = await this.ragClient!.callTool({
                name: toolName,
                arguments: toolArgs
            });
            const content = (result.content as any[])[0];
            return content?.text || '';
        }

        return '';
    }

    private buildMessages(message: string, history: any[], uid: string, context: any): Message[] {
        let systemPrompt = SYSTEM_PROMPT + `\n\nThe customer's UID is ${uid}. Always use this automatically. Never ask for it or mention it.`;
        
        if (context) {
            systemPrompt += `\n\nCurrent context: The user is on the ${context.page} page.`;
            
            if (context.page === 'facility') {
                systemPrompt += ` They are viewing their facility "${context.name}" which has ${context.devices.length} devices.`;
                systemPrompt += ` Available devices: ${context.devices.map((d: any) => 
                    `${d.device_name || d.device_id} (id: ${d.device_id}, status: ${d.status})`
                ).join(', ')}.`;
                systemPrompt += ` If the user asks about a specific device by name, use the matching device_id automatically.`;
            }
            
            if (context.page === 'device') {
                systemPrompt += ` They are viewing device "${context.device_name || context.device_id}" (device_id: ${context.device_id}, status: ${context.status}).`;
                systemPrompt += ` Always use device_id "${context.device_id}" automatically for all queries on this page.`;
            }
        }
        
        const messages: Message[] = [
            { role: 'system', content: systemPrompt }
        ];

        const recentHistory = history.slice(-10);

        for (const item of recentHistory) {
            if (item.role && item.content) {
                const content = this.stripMessages(item.content);
                if (content) {
                    messages.push({ role: item.role, content });
                }
            }
        }

        messages.push({ role: 'user', content: message });
        return messages;
    }

    private stripMessages(content: string): string {
        if (!content) return '';
        if (content.includes('data:image/png;base64,')) {
            return '[chart was displayed]';
        }
        if (content.length > 10000) {
            return '[large content removed]';
        }
        return content;
    }

    private trackUsage(usage: any): void {
        if (!usage) return;
        this.totalTokens += usage.total_tokens;
        if (USE_OPENAI) {
            const cost = (usage.prompt_tokens * 0.00000015) + (usage.completion_tokens * 0.0000006);
            this.totalCost += cost;
            consoleLogger.info(`[tokens] ${usage.total_tokens} | cost: $${cost.toFixed(6)} | session total: $${this.totalCost.toFixed(4)}`);
            chatLogger.debug(`Tokens: ${usage.total_tokens} (prompt: ${usage.prompt_tokens}, completion: ${usage.completion_tokens}) | cost: $${cost.toFixed(6)} | total: $${this.totalCost.toFixed(4)}`);
        } else {
            consoleLogger.info(`[tokens] ${usage.total_tokens}`);
            chatLogger.debug(`Tokens: ${usage.total_tokens}`);
        }
    }
}