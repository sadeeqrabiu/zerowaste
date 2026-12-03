import {
  ConfigFileAuthenticationDetailsProvider,
  Region,
  SimpleAuthenticationDetailsProvider,
} from "oci-common";
import { GenerativeAiAgentRuntimeClient } from "oci-generativeaiagentruntime";

const DEFAULT_AGENT_ENDPOINT_ID =
  "ocid1.genaiagentendpoint.oc1.uk-london-1.amaaaaaa7neoh7iavx6bbka3dk3id3l55p6b5kiijhrx5osgpwpr3gt3mz4q";

let runtimeClient: GenerativeAiAgentRuntimeClient | undefined;

export function getAgentRuntimeClient() {
  const regionId = process.env.OCI_REGION || "uk-london-1";
  const endpointId =
    process.env.OCI_GENAI_AGENT_ENDPOINT_ID?.trim() || DEFAULT_AGENT_ENDPOINT_ID;

  if (!runtimeClient) {
    const tenancyId = process.env.OCI_TENANCY_OCID?.trim();
    const userId = process.env.OCI_USER_OCID?.trim();
    const fingerprint = process.env.OCI_FINGERPRINT?.trim();
    const privateKey = process.env.OCI_PRIVATE_KEY?.replace(/\\n/g, "\n").trim();
    const credentials = [tenancyId, userId, fingerprint, privateKey];
    const credentialCount = credentials.filter(Boolean).length;
    const hasCompleteEnvironmentCredentials =
      Boolean(tenancyId) && Boolean(userId) && Boolean(fingerprint) && Boolean(privateKey);

    if (credentialCount > 0 && !hasCompleteEnvironmentCredentials) {
      throw new Error(
        "OCI environment authentication requires OCI_TENANCY_OCID, OCI_USER_OCID, OCI_FINGERPRINT, and OCI_PRIVATE_KEY."
      );
    }

    const provider =
      tenancyId && userId && fingerprint && privateKey
        ? new SimpleAuthenticationDetailsProvider(
            tenancyId,
            userId,
            fingerprint,
            privateKey,
            process.env.OCI_PRIVATE_KEY_PASSPHRASE?.trim() || null,
            Region.fromRegionId(regionId)
          )
        : new ConfigFileAuthenticationDetailsProvider(
            process.env.OCI_CONFIG_FILE || undefined,
            process.env.OCI_PROFILE || "DEFAULT"
          );

    runtimeClient = new GenerativeAiAgentRuntimeClient({
      authenticationDetailsProvider: provider,
    });
    runtimeClient.regionId = regionId;
  }

  return { client: runtimeClient, endpointId };
}
