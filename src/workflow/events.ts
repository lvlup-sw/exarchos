/** Maps persisted stage events to the labels used by the workflow log. */
export function mapExternalToInternalType(externalType: string): string {
  if (externalType === 'workflow.transition') return 'transition';
  if (externalType === 'workflow.fix-cycle') return 'fix-cycle';
  return externalType;
}
