// Sums up the checks. A signed label is the only strong evidence. Everything else is a hint.
export function verdict({ credentials, tags, spectrum }) {
  if (credentials.status === 'found') {
    return { level: 'found', title: 'AI label found', text: credentials.trusted
      ? 'A signed label says AI was used, and the label checks out.'
      : 'A signed label says AI was used, and the file matches it.' };
  }
  const hints = [credentials, tags, spectrum].filter((c) => c.status === 'hint').length;
  if (hints) {
    return { level: 'hint', title: hints > 1 ? 'Some signs of AI' : 'One sign of AI',
      text: 'These are hints. They can be wrong, so don’t treat them as proof.' };
  }
  return { level: 'clear', title: 'No AI flags found', text: 'This doesn’t prove that a person made it. Flags can get lost, and some AI tools add none.' };
}
