import winston from 'winston';
import path from 'path';
import fs from 'fs';

const logsDir = path.join(process.cwd(), 'logs');
fs.mkdirSync(logsDir, { recursive: true });

// console logger — clean output
export const consoleLogger = winston.createLogger({
    level: 'info',
    format: winston.format.combine(
        winston.format.colorize(),
        winston.format.printf(({ level, message }) => `${level}: ${message}`)
    ),
    transports: [
        new winston.transports.Console()
    ]
});

// chat logger — full detail to file
export const chatLogger = winston.createLogger({
    level: 'debug',
    format: winston.format.combine(
        winston.format.timestamp({ format: 'YYYY-MM-DD HH:MM:SS' }),
        winston.format.printf(({ timestamp, message }) => `${timestamp} ${message}`)
    ),
    transports: [
        new winston.transports.File({
            filename: path.join(logsDir, 'chat.log'),
            options: { flags: 'a' }
        })
    ]
});