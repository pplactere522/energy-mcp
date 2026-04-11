import cron from 'node-cron';
import OpenAI from 'openai';
import { getMeterInfo, getLatestReadings, getPQEventCount, getWaveformEvents, getAllActiveSubscriptions, getAllActiveAlerts, getAllActiveScheduledReports, getAllActiveSmartAlerts, getHistoricalAverage } from './db.js';
import { generateDigestHtml } from './digestService';
import { sendEmail } from './emailClient';

export class Scheduler {
    
    constructor() {

    }

    async Run() {
        console.log('Initializing scheduler');
        cron.schedule('* * * * *', async () => {
            const now = new Date();
            const currentTime = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
            const currentDay = now.getDay(); // 0 = Sunday, 1 = Monday...    
            
            const subscriptions = getAllActiveSubscriptions();

            for (const sub of subscriptions) {
                if (sub.send_time !== currentTime) continue;
                if (sub.frequency === 'weekly' && sub.day_of_week !== currentDay) continue;

                try {
                    const html = await generateDigestHtml(sub.uid);
                    await sendEmail(sub.email, '⚡ Your Energy Portal Digest', html)
                    console.log(`Digest sent to ${sub.email}`);
                } catch (err) {
                    console.error(`Failed to send digest to ${sub.email}:`, err);
                }
            }
        });

        cron.schedule('* * * * *', async () => {
        const now = new Date();
        const currentTime = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
        const currentDay = now.getDay();

        const reports = getAllActiveScheduledReports();

        for (const report of reports) {
            if (report.send_time !== currentTime) continue;
            if (report.frequency === 'weekly' && report.day_of_week !== currentDay) continue;

            try {
            console.log(`Scheduled report due: ${report.report_type} for ${report.email} — not yet implemented`);
            } catch (err) {
            console.error(`Scheduled report failed for ${report.id}:`, err);
            }
        }
        });        

        cron.schedule('* * * * *', async () => {
            const alerts = getAllActiveAlerts();

            for (const alert of alerts) {
                try {
                    const readings = getLatestReadings(alert.uid, alert.device_id) as any[];
                    if (!readings || readings.length === 0) continue;

                    // const deviceName = getMeterInfo(alert.uid, alert.device_id)?.name ?? alert.device_id
                    let triggered = false;
                    let message = '';

                    const deviceIds = alert.device_id.split(',');                
                    for (const deviceId of deviceIds) {
                        const readings = getLatestReadings(alert.uid, deviceId) as any[];
                        if (!readings || readings.length === 0) continue;
                        const deviceName = getMeterInfo(alert.uid, deviceId)?.name ?? deviceId;
                    
                    

                        switch (alert.alert_type) {
                            case 'peak_demand': {
                            const watts = readings.find((r: any) => r.field === 'watts');
                            if (watts && alert.threshold && watts.value > alert.threshold) {
                                triggered = true;
                                message = `Peak demand alert: ${deviceName} is drawing ${watts.value.toFixed(0)}W, exceeding threshold of ${alert.threshold}W.`;
                            }
                            break;
                            }
                            case 'pq': {
                            const pqCount = getPQEventCount(alert.uid, deviceId) as any;
                            if (pqCount && alert.threshold && pqCount.count > alert.threshold) {
                                triggered = true;
                                message = `PQ alert: ${deviceName} has ${pqCount.count} power quality events, exceeding threshold of ${alert.threshold}.`;
                            }
                            break;
                            }
                            case 'wages': {
                            const current = readings.find((r: any) => r.field === 'current.a');
                            if (current && alert.threshold && current.value > alert.threshold) {
                                triggered = true;
                                message = `WAGES leak alert: ${deviceName} current (${current.value.toFixed(2)}A) exceeds threshold of ${alert.threshold}A.`;
                            }
                            break;
                            }
                            case 'waveform': {
                            const waveforms = getWaveformEvents(alert.uid, deviceId, 1) as any[];
                            if (waveforms && waveforms.length > 0) {
                                triggered = true;
                                message = `Waveform alert: ${deviceName} recorded a waveform event (${waveforms[0].trigger_type}) at ${waveforms[0].trigger_time}.`;
                            }
                            break;
                            }
                        }
                        

                        if (triggered) {
                            await sendEmail(
                                alert.email, 
                                `⚠️ Energy Portal Alert — ${deviceName}`,
                                `<div style="font-family:sans-serif;padding:20px;">
                                    <h2 style="color:#ef4444;">⚠️ Alert Triggered</h2>
                                    <p>${message}</p>
                                    <p style="color:#6b7280;font-size:13px;">Device: ${deviceName}<br/>Alert type: ${alert.alert_type}</p>
                                    <a href="http://localhost:5173/device/${deviceId}" style="background:#4f46e5;color:white;padding:10px 20px;border-radius:8px;text-decoration:none;font-size:14px;">View Device →</a>
                                </div>`
                            );
                            console.log(`Alert sent to ${alert.email} for ${deviceName}`);
                        }
                    }
                } catch (err) {
                    console.error(`Alert check failed for alert ${alert.id}:`, err);
                }
            }
        });

        // Smart Alerts job — AI-generated personalized notifications
        const USE_OPENAI = process.env.USE_OPENAI?.toLowerCase() === 'true';
        const openaiClient = new OpenAI(
            USE_OPENAI
                ? { apiKey: process.env.OPENAI_API_KEY }
                : { baseURL: 'http://localhost:11434/v1', apiKey: 'ollama' }
        );
        const smartModel = USE_OPENAI ? (process.env.OPENAI_MODEL ?? 'gpt-4o-mini') : 'qwen2:7b';

        cron.schedule('* * * * *', async () => {
            const smartAlerts = getAllActiveSmartAlerts();

            for (const alert of smartAlerts) {
                try {
                    const deviceIds = alert.device_id.split(',');

                    for (const deviceId of deviceIds) {
                        const readings = getLatestReadings(alert.uid, deviceId) as any[];
                        if (!readings || readings.length === 0) continue;

                        const deviceName = getMeterInfo(alert.uid, deviceId)?.name ?? deviceId;
                        let triggered = false;
                        let triggerContext = '';

                        switch (alert.alert_type) {
                            case 'peak_demand': {
                                const watts = readings.find((r: any) => r.field === 'watts');
                                const historicalAvg = getHistoricalAverage(alert.uid, deviceId, 'watts');
                                if (watts && alert.threshold && watts.value > alert.threshold) {
                                    triggered = true;
                                    triggerContext = `Device "${deviceName}" is drawing ${watts.value.toFixed(0)}W, which exceeds the configured threshold of ${alert.threshold}W.${historicalAvg ? ` The 7-day historical average for this device is ${historicalAvg.toFixed(0)}W.` : ''}`;
                                }
                                break;
                            }
                            case 'pq': {
                                const pqCount = getPQEventCount(alert.uid, deviceId) as any;
                                if (pqCount && alert.threshold && pqCount > alert.threshold) {
                                    triggered = true;
                                    triggerContext = `Device "${deviceName}" has recorded ${pqCount} power quality events this month, exceeding the threshold of ${alert.threshold} events.`;
                                }
                                break;
                            }
                            case 'wages': {
                                const current = readings.find((r: any) => r.field === 'current.a');
                                const historicalAvg = getHistoricalAverage(alert.uid, deviceId, 'current.a');
                                if (current && alert.threshold && current.value > alert.threshold) {
                                    triggered = true;
                                    triggerContext = `Device "${deviceName}" current on phase A is ${current.value.toFixed(2)}A, exceeding the threshold of ${alert.threshold}A.${historicalAvg ? ` The 7-day historical average is ${historicalAvg.toFixed(2)}A.` : ''}`;
                                }
                                break;
                            }
                            case 'waveform': {
                                const waveforms = getWaveformEvents(alert.uid, deviceId, 1) as any[];
                                if (waveforms && waveforms.length > 0) {
                                    triggered = true;
                                    triggerContext = `Device "${deviceName}" recorded a waveform event of type "${waveforms[0].trigger_type}" at ${waveforms[0].trigger_time}.`;
                                }
                                break;
                            }
                        }

                        if (triggered) {
                            try {
                                const completion = await openaiClient.chat.completions.create({
                                    model: smartModel,
                                    messages: [
                                        {
                                            role: 'system',
                                            content: `You are an AI assistant for an energy management portal. 
                                            Write a concise, friendly, and informative alert notification email body (HTML format) for a customer. 
                                            Include: what happened, why it may matter, and 1-2 practical suggestions to investigate or resolve it. 
                                            Keep it under 150 words. Do not include subject line or greeting — just the body content.`
                                        },
                                        {
                                            role: 'user',
                                            content: `Generate a smart alert email body for the following event:\n${triggerContext}`
                                        }
                                    ]
                                });

                                const aiBody = completion.choices[0]?.message?.content ?? triggerContext;
                                const alertTypeLabel = alert.alert_type.replace(/_/g, ' ').replace(/\b\w/g, c => c.toUpperCase());

                                await sendEmail(
                                    alert.email,
                                    `🤖 Smart Alert — ${alertTypeLabel} on ${deviceName}`,
                                    `<div style="font-family:sans-serif;padding:20px;max-width:600px;">
                                        <h2 style="color:#6366f1;">🤖 Smart Alert — ${alertTypeLabel}</h2>
                                        <p style="color:#374151;">${aiBody.replace(/\n/g, '<br/>')}</p>
                                        <hr style="border:none;border-top:1px solid #e5e7eb;margin:16px 0;"/>
                                        <p style="color:#6b7280;font-size:12px;">Device: ${deviceName} &nbsp;|&nbsp; Alert type: ${alertTypeLabel}</p>
                                        <a href="${process.env.FRONTEND_URL ?? 'http://localhost:5173'}/device/${deviceId}" 
                                           style="display:inline-block;background:#6366f1;color:white;padding:10px 20px;border-radius:8px;text-decoration:none;font-size:14px;margin-top:8px;">
                                           View Device →
                                        </a>
                                    </div>`
                                );
                                console.log(`Smart alert sent to ${alert.email} for ${deviceName}`);
                            } catch (aiErr) {
                                console.error(`Smart alert OpenAI/email failed for ${deviceId}:`, aiErr);
                            }
                        }
                    }
                } catch (err) {
                    console.error(`Smart alert check failed for alert ${alert.id}:`, err);
                }
            }
        });

        console.log('Scheduler initialized');
    }
    
}

