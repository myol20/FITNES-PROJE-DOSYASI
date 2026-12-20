const patterns: readonly { id: string; re: RegExp }[] = [
  {
    id: "private-key",
    re: /-----BEGIN (?:RSA |OPENSSH |EC )?PRIVATE KEY-----/,
  },
  { id: "aws-access-key", re: /AKIA[0-9A-Z]{16}/ },
  { id: "stripe-live", re: /sk_live_[0-9a-zA-Z]{10,}/ },
  { id: "github-token", re: /ghp_[0-9A-Za-z]{20,}/ },
  { id: "openai-key", re: /sk-[A-Za-z0-9]{20,}/ },
];

export function findSecretPatterns(text: string): string[] {
  const hits: string[] = [];
  for (const pattern of patterns) {
    if (pattern.re.test(text)) {
      hits.push(pattern.id);
    }
  }
  return hits;
}
