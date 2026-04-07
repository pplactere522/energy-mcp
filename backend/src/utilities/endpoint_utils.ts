export function get_readings(latest: any) {
    // extract key readings
    const getReading = (field: string) => 
        latest.find((r: any) => r.field === field)?.value || null;    
    return {
        voltage_a:   getReading('readings.voltage.a'),
        voltage_b:   getReading('readings.voltage.b'),
        voltage_c:   getReading('readings.voltage.c'),
        current_a:    getReading('readings.current.a'),
        current_b:    getReading('readings.current.b'),
        current_c:    getReading('readings.current.c'),
        watts_total : getReading('readings.watts.total'),
        energy_wh_q14: getReading('energy.wh.q14'),
        energy_wh_q23: getReading('energy.wh.q23'),
        energy_varh_q12: getReading('energy.varh.q12'),
        energy_varh_q34: getReading('energy.varh.q34'),               
        energy_vah_q1234: getReading('energy.vah.q1234'),                
        energy_interval_wh_q14: getReading('energy.interval.wh.q14'),
        energy_interval_wh_q23: getReading('energy.interval.wh.q23'),
        energy_interval_varh_q12: getReading('energy.interval.varh.q12'),
        energy_interval_varh_q34: getReading('energy.interval.varh.q34'),               
        energy_interval_vah_q1234: getReading('energy.interval.vah.q1234'),
        demand_interval_wh_q14: getReading('demand.interval.wh.q14'),
        demand_interval_wh_q23: getReading('demand.interval.wh.q23'),
        demand_interval_varh_q12: getReading('demand.interval.varh.q12'),
        demand_interval_varh_q34: getReading('demand.interval.varh.q34'),               
        demand_interval_vah_q1234: getReading('demand.interval.vah.q1234'),                
        demand_watt_pos_total: getReading('demand.watt.pos.total'),
        demand_watt_neg_total: getReading('demand.watt.neg.total'),
        demand_var_pos_total: getReading('demand.var.pos.total'),
        demand_var_neg_total: getReading('demand.var.neg.total'),                
        demand_va_total: getReading('demand.var.total'),                
        frequency:    getReading('readings.frequency'),
        power_factor: getReading('readings.powerfactor.total'),
        thd_voltage_a: getReading('thd.voltage.a'),
        thd_voltage_b: getReading('thd.voltage.b'),
        thd_voltage_c: getReading('thd.voltage.c'),
        thd_current_a: getReading('thd.current.a'),
        thd_current_b: getReading('thd.current.b'),
        thd_current_c: getReading('thd.current.c'),            
    };
}

export async function getAIResponse(prompt: string, max_tokens: number = 500) {
    return await fetch('https://api.openai.com/v1/chat/completions', {
        method: 'POST',
        headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${process.env.OPENAI_API_KEY}`,
        },
        body: JSON.stringify({
        model: process.env.OPENAI_MODEL,
        max_tokens: max_tokens,
        messages: [{ role: 'user', content: prompt }],
        }),
    });
}