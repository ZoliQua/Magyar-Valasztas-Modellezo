/** Közös mandátumszabályok a szimulációhoz és a tényleges eredményhez. */

/**
 * Gyűjtőkategóriák, nem valódi pártlisták: "other" = kis pártok és függetlenek
 * összege, "nemzetisegi" = nemzetiségi listák. Pártlistás mandátumot, küszöböt
 * és töredékszavazatot nem kaphatnak.
 */
export const COLLECTIVE_PARTIES: ReadonlySet<string> = new Set(['other', 'nemzetisegi']);

/** Parlamenti küszöb egy párt listájára */
export const THRESHOLD = 0.05;

/** Országos listás mandátumok száma */
export const LIST_SEATS = 93;

export const MAJORITY = 100;
export const SUPERMAJORITY = 133;

export function summarizeSeats(oevkSeats: Record<string, number>, listSeats: Record<string, number>) {
  const totalSeats: Record<string, number> = { ...oevkSeats };
  for (const [party, seats] of Object.entries(listSeats)) {
    totalSeats[party] = (totalSeats[party] || 0) + seats;
  }
  const leader = Object.entries(totalSeats).find(([, seats]) => seats >= MAJORITY);
  return {
    totalSeats,
    majority: leader ? leader[0] : null,
    supermajority: !!leader && leader[1] >= SUPERMAJORITY,
  };
}
