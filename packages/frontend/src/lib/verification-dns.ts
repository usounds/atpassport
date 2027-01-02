import { Resolver } from "node:dns/promises";
import { domainSchema } from "./schemas";

export async function verifyDnsTxt(domain: string, did: string): Promise<"verified" | "verification_mismatch" | "dns_failed"> {
  if (!domainSchema.safeParse(domain).success || domain.length > 241) return "dns_failed";
  try {
    const resolver = new Resolver({ timeout: 3000, tries: 1 });
    const records = await resolver.resolveTxt(`_atpassport.${domain}.`);
    return records.some(chunks => chunks.join("") === `did=${did}`)
      ? "verified"
      : "verification_mismatch";
  } catch (error) {
    const code = (error as NodeJS.ErrnoException).code;
    return code === "ENODATA" || code === "ENOTFOUND" ? "verification_mismatch" : "dns_failed";
  }
}
