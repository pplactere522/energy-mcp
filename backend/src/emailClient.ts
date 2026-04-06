import nodemailer from 'nodemailer';

const transporter = nodemailer.createTransport({
    service: 'gmail',
    auth: {
        user: process.env.GMAIL_USER,
        pass: process.env.GMAIL_APP_PASSWORD,   
    }
});

export async function sendEmail(
    to: string,
    subject: string,
    html: string
): Promise<void> {
    await transporter.sendMail({
        from: `"Energy Portal" <${process.env.GMAIL_USER}>`,
        to,
        subject,
        html,
    });
}