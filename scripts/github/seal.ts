// Encrypt a GitHub Actions secret value for the repo's public key: a libsodium sealed box (NaCl
// crypto_box_seal), the wire format createOrUpdateRepoSecret expects (same as `gh secret set`).
// Internal to secrets.ts; kept out of the github barrel.
import sodium from "libsodium-wrappers";

export async function sealForGitHub(publicKeyBase64: string, value: string): Promise<string> {
  await sodium.ready;
  const key = Buffer.from(publicKeyBase64, "base64");
  if (key.length !== sodium.crypto_box_PUBLICKEYBYTES) {
    throw new Error(`The repo's Actions public key must be a ${sodium.crypto_box_PUBLICKEYBYTES}-byte key (got ${key.length} bytes)`);
  }
  return Buffer.from(sodium.crypto_box_seal(Buffer.from(value, "utf8"), key)).toString("base64");
}
