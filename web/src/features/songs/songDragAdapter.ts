export const SONG_DRAG_TYPE = 'application/x-sonarly-songs';

export function getSongDragItems(ids: string[]): Record<string, string>[] {
  return [{ [SONG_DRAG_TYPE]: JSON.stringify(ids) }];
}

export function parseSongDragValue(value: string): string[] {
  try {
    const parsed: unknown = JSON.parse(value);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((id): id is string => typeof id === 'string');
  } catch {
    return [];
  }
}
