export const contentSources = ['live','video','showcase','other'] as const;
export type ContentSource = typeof contentSources[number];
export type ContentScope = 'all' | ContentSource;
export const contentLabels: Record<ContentScope,string> = {all:'Semua konten',live:'LIVE',video:'Video',showcase:'Showcase',other:'Lainnya'};
export function isContentScope(value: unknown): value is ContentScope {
  return typeof value==='string' && (value==='all'||contentSources.some(s=>s===value));
}
export function isLiveContext(f:{hostId?:string;studioId?:string;ownerId?:string;actualHostId?:string;sessionId?:string;attribution?:string}) {
  return !!(f.hostId||f.studioId||f.ownerId||f.actualHostId||f.sessionId!==undefined||(f.attribution&&f.attribution!=='not_applicable'));
}
