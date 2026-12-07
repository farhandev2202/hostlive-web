export function importStep(state: { preview: boolean; completed: boolean; busy: boolean }) {
  if (state.completed) return 3;
  return state.preview ? 2 : 1;
}

export function canCommitImport(state: {
  hasFile: boolean; hasDestination: boolean; hasPreview: boolean;
  financeRows: number; hasLockedSession: boolean; busy: boolean;
}) {
  return state.hasFile && state.hasDestination && state.hasPreview &&
    state.financeRows > 0 && !state.hasLockedSession && !state.busy;
}
