// The Actions-secret encryption (scripts/github/seal.ts): a libsodium sealed box against the repo's public
// key, the wire format GitHub's createOrUpdateRepoSecret expects (same as `gh secret set`). Proven by opening
// the sealed value with the matching private key.
import { describe, it, expect } from "vitest";
import sodium from "libsodium-wrappers";
import { sealForGitHub } from "../../scripts/github/seal.js";

describe("sealForGitHub", () => {
  it("seals a value that the repo key's private half opens back to the original", async () => {
    await sodium.ready;
    const kp = sodium.crypto_box_keypair();
    const publicKey = Buffer.from(kp.publicKey).toString("base64");
    const sealed = await sealForGitHub(publicKey, "ci-token-värde-123");
    const opened = sodium.crypto_box_seal_open(Buffer.from(sealed, "base64"), kp.publicKey, kp.privateKey);
    expect(Buffer.from(opened).toString("utf8")).toBe("ci-token-värde-123");
  });

  it("each seal is fresh (an ephemeral key per call)", async () => {
    await sodium.ready;
    const kp = sodium.crypto_box_keypair();
    const publicKey = Buffer.from(kp.publicKey).toString("base64");
    expect(await sealForGitHub(publicKey, "x")).not.toBe(await sealForGitHub(publicKey, "x"));
  });

  it("refuses a public key that is not a 32-byte key", async () => {
    await expect(sealForGitHub(Buffer.from("short").toString("base64"), "x")).rejects.toThrow(/32-byte/);
  });
});
