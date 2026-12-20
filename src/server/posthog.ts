import { PostHog } from "posthog-node";
import manifest from "../../package.json";

let client: PostHog | undefined;
export function configuredClient() {
  const key = process.env.POSTHOG_PROJECT_TOKEN;
  if (!key) return null;
  const region = process.env.POSTHOG_REGION;
  if (region !== "us" && region !== "eu") return null;
  return (client ??= new PostHog(key, {
    host: "https://" + region + ".i.posthog.com",
    logs: {
      serviceName: "bob-platform",
      resourceAttributes: {
        "deployment.environment.name": process.env.NODE_ENV,
        "service.version": manifest.version,
      },
    },
    privacyMode: true,
    disableGeoip: true,
    enableExceptionAutocapture: false,
    fetchRetryCount: 0,
    requestTimeout: 3000,
  }));
}
