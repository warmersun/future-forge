/*
Copyright © 2026 Warmer Sun Education, a sole proprietorship by Tamas Simon

This file is part of Future Forge.

Future Forge is free software: you can redistribute it and/or modify
it under the terms of the GNU General Public License as published by
the Free Software Foundation, either version 3 of the License, or
(at your option) any later version.

Future Forge is distributed in the hope that it will be useful,
but WITHOUT ANY WARRANTY; without even the implied warranty of
MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE. See the
GNU General Public License for more details.

You should have received a copy of the GNU General Public License
along with Future Forge. If not, see <https://www.gnu.org/licenses/>.
*/

import { defineConfig } from "@neon/config/v1";
import { cacheDeploymentEnv } from "./portal/functions/ai-cache-env.ts";

// Production portal Function on proud-hill-53375382/main only. Deploy with
// --config neon.portal.ts; the default neon.ts also declares a dev smoke Function.
export default defineConfig({
  auth: false,
  buckets: {
    assets: { access: "private" },
    quests: { access: "private" },
    "ai-cache": { access: "private" },
  },
  functions: {
    cloudapi: {
      name: "Warmer Sun Cloud API",
      source: "portal/functions/cloud-api-entry.mjs",
      externalPackages: ["sharp"],
      env: {
        ...cacheDeploymentEnv(process.env),
        FF_QUESTS_BUCKET: "quests",
        FF_PREDICTION_BANK_ROOT: "https://warmersun.com/predictions/",
        FF_PORTAL_UI_URL: "https://warmersun.com/portal/",
        FF_PUBLIC_ORIGIN: process.env.FF_PUBLIC_ORIGIN || "https://cloud.warmersun.com",
        CLERK_SECRET_KEY: process.env.CLERK_SECRET_KEY!,
        CLERK_PUBLISHABLE_KEY: process.env.CLERK_PUBLISHABLE_KEY!,
        CLERK_WEBHOOK_SECRET: process.env.CLERK_WEBHOOK_SECRET!,
        // Preserve the existing device-session key when one is configured.
        // Otherwise keep the game-session helper's Clerk-secret fallback.
        ...(process.env.FF_PORTAL_SESSION_SECRET
          ? { FF_PORTAL_SESSION_SECRET: process.env.FF_PORTAL_SESSION_SECRET }
          : {}),
        FF_API_SECRET: process.env.FF_API_SECRET!,
        FF_CONTENT_PLAN_SLUGS: process.env.FF_CONTENT_PLAN_SLUGS!,
        FF_CLOUD_AI_BUDGET: process.env.FF_CLOUD_AI_BUDGET || "15000",
        ...(process.env.FF_STRIPE_TOPUP_URL
          ? { FF_STRIPE_TOPUP_URL: process.env.FF_STRIPE_TOPUP_URL }
          : {}),
        ...(process.env.FF_STRIPE_TOPUP_LINK_ID
          ? { FF_STRIPE_TOPUP_LINK_ID: process.env.FF_STRIPE_TOPUP_LINK_ID }
          : {}),
        ...(process.env.FF_STRIPE_PRICE_ID
          ? { FF_STRIPE_PRICE_ID: process.env.FF_STRIPE_PRICE_ID }
          : {}),
        ...(process.env.STRIPE_WEBHOOK_SECRET
          ? { STRIPE_WEBHOOK_SECRET: process.env.STRIPE_WEBHOOK_SECRET }
          : {}),
        FF_QUOTA_TEXT_IN_PER_KTOK: process.env.FF_QUOTA_TEXT_IN_PER_KTOK!,
        FF_QUOTA_TEXT_OUT_PER_KTOK: process.env.FF_QUOTA_TEXT_OUT_PER_KTOK!,
        FF_QUOTA_TEXT_HOLD: process.env.FF_QUOTA_TEXT_HOLD!,
        FF_QUOTA_TEXT_MAX_OUT: process.env.FF_QUOTA_TEXT_MAX_OUT!,
        FF_QUOTA_IMAGE: process.env.FF_QUOTA_IMAGE!,
        FF_QUOTA_TTS_PER_KCHAR: process.env.FF_QUOTA_TTS_PER_KCHAR!,
        FF_QUOTA_VOICE_PER_MIN: process.env.FF_QUOTA_VOICE_PER_MIN!,
        FF_GAME_DEVICE_ORIGINS: process.env.FF_GAME_DEVICE_ORIGINS!,
      },
    },
  },
  branch: () => ({}),
});
