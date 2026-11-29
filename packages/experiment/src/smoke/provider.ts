import { createAnthropic } from "@ai-sdk/anthropic";
import { createOpenAI } from "@ai-sdk/openai";
import { createOpenAICompatible } from "@ai-sdk/openai-compatible";
import { oidcFederationProvider } from "@anthropic-ai/sdk/lib/credentials/oidc-federation";
import { TokenCache } from "@anthropic-ai/sdk/lib/credentials/token-cache";
import { z } from "zod";
import type { Settings } from "./settings";

function federation() {
  const rule = process.env.ANTHROPIC_FEDERATION_RULE_ID;
  const organization = process.env.ANTHROPIC_ORGANIZATION_ID;
  if (!rule || !organization) return undefined;
  const tokens = new TokenCache(
    oidcFederationProvider({
      federationRuleId: rule,
      organizationId: organization,
      serviceAccountId: process.env.ANTHROPIC_SERVICE_ACCOUNT_ID,
      workspaceId: process.env.ANTHROPIC_WORKSPACE_ID,
      baseURL: "https://api.anthropic.com",
      fetch,
      identityTokenProvider: async () => {
        const file = process.env.ANTHROPIC_IDENTITY_TOKEN_FILE;
        if (file) return (await Bun.file(file).text()).trim();
        const endpoint = new URL(process.env.ACTIONS_ID_TOKEN_REQUEST_URL ?? "");
        endpoint.searchParams.set("audience", "https://api.anthropic.com");
        const result = await fetch(endpoint, {
          headers: { Authorization: `Bearer ${process.env.ACTIONS_ID_TOKEN_REQUEST_TOKEN ?? ""}` },
          signal: AbortSignal.timeout(10000),
        });
        if (!result.ok) throw new Error("GitHub identity unavailable");
        return z.object({ value: z.string().min(1) }).parse(await result.json()).value;
      },
    }),
  );
  return { authToken: () => tokens.getToken(), headers: { "anthropic-beta": "oauth-2025-04-20" } };
}

export function languageModel(settings: Settings) {
  const keyName =
    settings.keyEnv ?? (settings.provider === "anthropic" ? "ANTHROPIC_API_KEY" : "OPENAI_API_KEY");
  const apiKey = process.env[keyName];
  if (settings.provider === "anthropic") {
    const credentials = apiKey ? { apiKey } : federation();
    return credentials
      ? {
          model: createAnthropic({ ...credentials, baseURL: "https://api.anthropic.com/v1" })(
            settings.model,
          ),
        }
      : { problem: `missing ${keyName} or federation configuration` };
  }
  if (!apiKey) return { problem: `missing ${keyName}` };
  if (settings.provider === "openai-compatible") {
    if (!settings.baseURL) return { problem: "configure the compatible endpoint URL" };
    return {
      model: createOpenAICompatible({ name: "compatible", baseURL: settings.baseURL, apiKey })(
        settings.model,
      ),
    };
  }
  return { model: createOpenAI({ apiKey, baseURL: "https://api.openai.com/v1" })(settings.model) };
}
