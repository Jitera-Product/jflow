const OLD = /^(P-[A-Z0-9]+-\d+) /i;

// An old folder "<P-ID> <name>/" keeps its ID as the key, so its gate links and signatures stay valid.
export const keyOfFolder = (entry: string, slugId: string): string => OLD.exec(entry)?.[1] ?? slugId;
