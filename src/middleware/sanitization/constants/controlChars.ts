/**
 * ASCII control characters (C0 0x00-0x1F plus DEL 0x7F).
 */
// biome-ignore lint: matching control characters is the whole point of this pattern
export const CONTROL_CHARS_REGEX = /[\x00-\x1F\x7F]/;
// biome-ignore lint: matching control characters is the whole point of this pattern
export const CONTROL_CHARS_GLOBAL_REGEX = /[\x00-\x1F\x7F]/g;
