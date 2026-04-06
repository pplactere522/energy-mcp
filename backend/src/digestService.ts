import { getFacilitySummaryData, getDeviceHealthData, getDeviceWattReadings, getFacilityDevices, getMeterInfo } from './db';

const DEFAULT_RATE = 0.12;
const DEFAULT_HOURS = 720;

export async function generateDigestHtml(uid: string): Promise<string> {
    // Anomaly summary
    const summary = getFacilitySummaryData(uid);

    // Health scores - reuse the same OpenAI call pattern
    const healthRaw = getDeviceHealthData(uid);
    const devices = getFacilityDevices(uid) as { device_id: string; device_name: string }[];
    const nameMap: Record<string, string> = {};
    for (const d of devices) nameMap[d.device_id] = d.device_name ?? d.device_id;
    
    // Cost estimate
    const wattReadings = getDeviceWattReadings(uid);
    const totalAvgWatts = wattReadings.reduce((sum, r) => sum + r.avg_watts, 0);
    const totalKwh = (totalAvgWatts / 1000) * DEFAULT_HOURS;
    const totalCost = totalKwh * DEFAULT_RATE;

    const month = new Date().toLocaleString('default', { month: 'long', year: 'numeric' });
    return `
<!DOCTYPE html>
<html>
<body style="font-family: sans-serif; background: #f9fafb; padding: 20px; color: #111827;">
  <div style="max-width: 600px; margin: 0 auto; background: white; border-radius: 12px; overflow: hidden; box-shadow: 0 1px 3px rgba(0,0,0,0.1);">
    
    <div style="background: #4f46e5; padding: 24px;">
      <h1 style="color: white; margin: 0; font-size: 20px;">⚡ Energy Portal Digest</h1>
      <p style="color: #c7d2fe; margin: 4px 0 0;">${month}</p>
    </div>

    <div style="padding: 24px; border-bottom: 1px solid #e5e7eb;">
      <h2 style="font-size: 16px; margin: 0 0 12px;">Anomaly Summary</h2>
      <p style="color: #6b7280; margin: 0;">Voltage anomalies this month: <strong>${summary.totalVoltageAnomalies}</strong></p>
      <p style="color: #6b7280; margin: 4px 0 0;">Power factor anomalies: <strong>${summary.totalPfAnomalies}</strong></p>
      <p style="color: #6b7280; margin: 4px 0 0;">Most affected device: <strong>${summary.worstVoltageDevice}</strong></p>
      <p style="color: #6b7280; margin: 4px 0 0;">Total devices: <strong>${summary.deviceCount}</strong></p>
    </div>

    <div style="padding: 24px; border-bottom: 1px solid #e5e7eb;">
      <h2 style="font-size: 16px; margin: 0 0 12px;">Energy Cost Estimate</h2>
      <p style="color: #6b7280; margin: 0;">Estimated 30-day cost: <strong style="color: #4f46e5;">$${totalCost.toFixed(2)}</strong></p>
      <p style="color: #6b7280; margin: 4px 0 0;">Total average load: <strong>${Math.round(totalAvgWatts)}W</strong></p>
      <p style="color: #6b7280; margin: 4px 0 0;">Based on $${DEFAULT_RATE}/kWh</p>
    </div>

    <div style="padding: 24px;">
      <h2 style="font-size: 16px; margin: 0 0 4px;">Device Health</h2>
      <p style="color: #9ca3af; font-size: 13px; margin: 0 0 12px;">Log in to the portal to generate AI health scores for your devices.</p>
      <a href="http://localhost:5173/health" style="background: #4f46e5; color: white; padding: 10px 20px; border-radius: 8px; text-decoration: none; font-size: 14px;">View Portal →</a>
    </div>

  </div>
  <p style="text-align: center; color: #9ca3af; font-size: 12px; margin-top: 16px;">
    You're receiving this because you subscribed to the Energy Portal digest.
  </p>
</body>
</html>    
    `;
}
