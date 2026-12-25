/*
 * What an account may use. Nothing is premium yet: everyone who registers before there are premium
 * features keeps all of them for good, as a legacy user.
 */

export const TIERS = ['LEGACY', 'FREE', 'PREMIUM'] as const
export type Tier = (typeof TIERS)[number]

/** What new accounts become. Make it FREE when the premium model starts; existing accounts keep what they are. */
export const NEW_ACCOUNT_TIER: Tier = 'LEGACY'

/** Whether premium features are unlocked. Ask this rather than for a tier, so that legacy users are never left out. */
export const hasPremium = (tier: Tier) => tier !== 'FREE'
