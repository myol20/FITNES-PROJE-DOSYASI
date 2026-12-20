export type CachedExercise = {
  id: string;
  name: string;
  muscleGroup: string;
  equipment: string;
};

const TTL_MS = 60_000;

export class ExerciseCatalogCache {
  private items: CachedExercise[] | null = null;
  private until = 0;

  get(now = Date.now()): CachedExercise[] | null {
    if (!this.items || this.until <= now) {
      this.items = null;
      return null;
    }
    return this.items;
  }

  set(items: CachedExercise[], now = Date.now()): void {
    this.items = items;
    this.until = now + TTL_MS;
  }

  invalidate(): void {
    this.items = null;
    this.until = 0;
  }

  ttlMs(): number {
    return TTL_MS;
  }
}
