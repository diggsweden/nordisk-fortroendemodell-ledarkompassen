/**
 * The Mistral API host every client in this app talks to.
 *
 * Mistral serves three endpoints: global (`api.mistral.ai`), EU and US. The
 * global one makes no commitment about where inference runs, and it is what
 * every Mistral client falls back to when no server is named. Only the EU
 * endpoint keeps inference inside EU/EFTA data centres.
 * See https://docs.mistral.ai/inference/regional-inference
 *
 * This is a constant on purpose, not an env var: EU processing should not be
 * one configuration value away from being switched off.
 */
export const MISTRAL_EU_SERVER_URL = "https://api.eu.mistral.ai";
