export const DEFAULT_ACHIEVEMENTS = [
    {
        id: 'ach-1',
        titleKey: 'earlyAdopter',
        descriptionKey: 'earlyAdopterDesc',
        unlocked: true,
        progress: 1,
        target: 1,
        badgeColor: 'gold',
    },
    {
        id: 'ach-2',
        titleKey: 'streakMaster',
        descriptionKey: 'streakMasterDesc',
        unlocked: true,
        progress: 5,
        target: 5,
        badgeColor: 'purple',
    },
    {
        id: 'ach-3',
        titleKey: 'socialConnector',
        descriptionKey: 'socialConnectorDesc',
        unlocked: false,
        progress: 2,
        target: 5,
        badgeColor: 'emerald',
    },
    {
        id: 'ach-4',
        titleKey: 'explorer',
        descriptionKey: 'explorerDesc',
        unlocked: false,
        progress: 3,
        target: 5,
        badgeColor: 'blue',
    },
];
export function isSameUtcDay(isoTimestamp, referenceDate = new Date()) {
    if (!isoTimestamp)
        return false;
    const date = new Date(isoTimestamp);
    if (Number.isNaN(date.getTime()))
        return false;
    return (date.getUTCFullYear() === referenceDate.getUTCFullYear() &&
        date.getUTCMonth() === referenceDate.getUTCMonth() &&
        date.getUTCDate() === referenceDate.getUTCDate());
}
