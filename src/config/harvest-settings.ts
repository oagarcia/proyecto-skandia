export interface HarvestSettings {
    /** Days over which the gain is measured */
    windowDays: number;
    /** Minimum gain (%) that triggers an alert */
    minGainPct: number;
    /** Maximum distance (%) below the 12-month peak */
    maxDrawdownPct: number;
    /** Share of the gain (%) recommended to move */
    harvestPct: number;
}

// Public ID of "FPV Strategist Liquidez Col", the fund that receives the gains.
export const harvestTargetId = 'SKTEMP';

export const defaultHarvestSettings: HarvestSettings = {
    windowDays: 30,
    minGainPct: 5,
    maxDrawdownPct: 3,
    harvestPct: 100,
};

export const harvestSettingsLimits: Record<keyof HarvestSettings, { min: number; max: number }> = {
    windowDays: { min: 7, max: 180 },
    minGainPct: { min: 0.5, max: 100 },
    maxDrawdownPct: { min: 0, max: 100 },
    harvestPct: { min: 1, max: 100 },
};
