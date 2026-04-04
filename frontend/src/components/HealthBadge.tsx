interface HealthBadgeProps {
    score: number;
    reason?: string;
}

export default function HealthBadge({ score, reason }: HealthBadgeProps) {
    const color = score >= 8
    ? 'bg-green-500/20 text-green-400 border-green-500/30'
    : score >= 5
    ? 'bg-amber-500/20 text-amber-400 border-amber-500/30'
    : 'bg-red-500/20 text-red-400 border-red-500/30';

    return (
        <div className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full border text-xs font-semibold ${color}`} title={reason}>
           <span>{score}/10</span> 
        </div>
    );
}