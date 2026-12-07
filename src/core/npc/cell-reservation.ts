/**
 * Deterministic cell reservation table so multiple NPCs never overlap
 * on the same grid cell; ties are broken by lexicographical npcId.
 */
export class CellReservationTable {
  private readonly owners = new Map<string, string>();

  clear(): void {
    this.owners.clear();
  }

  reserve(npcId: string, cellX: number, cellZ: number): boolean {
    const key = `${cellX},${cellZ}`;
    const current = this.owners.get(key);
    if (!current || current === npcId) {
      this.owners.set(key, npcId);
      return true;
    }
    return npcId < current;
  }

  claimExclusive(npcId: string, cellX: number, cellZ: number): boolean {
    const key = `${cellX},${cellZ}`;
    const current = this.owners.get(key);
    if (!current || current === npcId) {
      this.owners.set(key, npcId);
      return true;
    }
    return false;
  }
}
