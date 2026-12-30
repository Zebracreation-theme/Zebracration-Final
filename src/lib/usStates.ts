export interface UsStateOption {
  code: string;
  name: string;
  defaultTaxRate: number;
}

export const US_STATES: UsStateOption[] = [
  { code: 'AL', name: 'Alabama', defaultTaxRate: 0.04 },
  { code: 'AK', name: 'Alaska', defaultTaxRate: 0.0 },
  { code: 'AZ', name: 'Arizona', defaultTaxRate: 0.056 },
  { code: 'AR', name: 'Arkansas', defaultTaxRate: 0.065 },
  { code: 'CA', name: 'California', defaultTaxRate: 0.0725 },
  { code: 'CO', name: 'Colorado', defaultTaxRate: 0.029 },
  { code: 'CT', name: 'Connecticut', defaultTaxRate: 0.0635 },
  { code: 'DE', name: 'Delaware', defaultTaxRate: 0.0 },
  { code: 'DC', name: 'District of Columbia', defaultTaxRate: 0.06 },
  { code: 'FL', name: 'Florida', defaultTaxRate: 0.06 },
  { code: 'GA', name: 'Georgia', defaultTaxRate: 0.04 },
  { code: 'HI', name: 'Hawaii', defaultTaxRate: 0.04 },
  { code: 'ID', name: 'Idaho', defaultTaxRate: 0.06 },
  { code: 'IL', name: 'Illinois', defaultTaxRate: 0.0625 },
  { code: 'IN', name: 'Indiana', defaultTaxRate: 0.07 },
  { code: 'IA', name: 'Iowa', defaultTaxRate: 0.06 },
  { code: 'KS', name: 'Kansas', defaultTaxRate: 0.065 },
  { code: 'KY', name: 'Kentucky', defaultTaxRate: 0.06 },
  { code: 'LA', name: 'Louisiana', defaultTaxRate: 0.0445 },
  { code: 'ME', name: 'Maine', defaultTaxRate: 0.055 },
  { code: 'MD', name: 'Maryland', defaultTaxRate: 0.06 },
  { code: 'MA', name: 'Massachusetts', defaultTaxRate: 0.0625 },
  { code: 'MI', name: 'Michigan', defaultTaxRate: 0.06 },
  { code: 'MN', name: 'Minnesota', defaultTaxRate: 0.0688 },
  { code: 'MS', name: 'Mississippi', defaultTaxRate: 0.07 },
  { code: 'MO', name: 'Missouri', defaultTaxRate: 0.0423 },
  { code: 'MT', name: 'Montana', defaultTaxRate: 0.0 },
  { code: 'NE', name: 'Nebraska', defaultTaxRate: 0.055 },
  { code: 'NV', name: 'Nevada', defaultTaxRate: 0.0685 },
  { code: 'NH', name: 'New Hampshire', defaultTaxRate: 0.0 },
  { code: 'NJ', name: 'New Jersey', defaultTaxRate: 0.0663 },
  { code: 'NM', name: 'New Mexico', defaultTaxRate: 0.0513 },
  { code: 'NY', name: 'New York', defaultTaxRate: 0.04 },
  { code: 'NC', name: 'North Carolina', defaultTaxRate: 0.0475 },
  { code: 'ND', name: 'North Dakota', defaultTaxRate: 0.05 },
  { code: 'OH', name: 'Ohio', defaultTaxRate: 0.0575 },
  { code: 'OK', name: 'Oklahoma', defaultTaxRate: 0.045 },
  { code: 'OR', name: 'Oregon', defaultTaxRate: 0.0 },
  { code: 'PA', name: 'Pennsylvania', defaultTaxRate: 0.06 },
  { code: 'RI', name: 'Rhode Island', defaultTaxRate: 0.07 },
  { code: 'SC', name: 'South Carolina', defaultTaxRate: 0.06 },
  { code: 'SD', name: 'South Dakota', defaultTaxRate: 0.042 },
  { code: 'TN', name: 'Tennessee', defaultTaxRate: 0.07 },
  { code: 'TX', name: 'Texas', defaultTaxRate: 0.0625 },
  { code: 'UT', name: 'Utah', defaultTaxRate: 0.061 },
  { code: 'VT', name: 'Vermont', defaultTaxRate: 0.06 },
  { code: 'VA', name: 'Virginia', defaultTaxRate: 0.053 },
  { code: 'WA', name: 'Washington', defaultTaxRate: 0.065 },
  { code: 'WV', name: 'West Virginia', defaultTaxRate: 0.06 },
  { code: 'WI', name: 'Wisconsin', defaultTaxRate: 0.05 },
  { code: 'WY', name: 'Wyoming', defaultTaxRate: 0.04 },
];

export const US_STATE_CODES = new Set(US_STATES.map((s) => s.code));

export const US_ZIP_REGEX = /^\d{5}(-\d{4})?$/;

export function isValidUsZip(zip: string): boolean {
  return US_ZIP_REGEX.test(zip.trim());
}

export function formatUsd(amount: number): string {
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
  }).format(Number.isFinite(amount) ? amount : 0);
}

export function getStateTaxRate(
  stateCode: string,
  overrides: Record<string, number> = {},
  fallback = 0.06,
): number {
  const code = stateCode.toUpperCase();
  if (typeof overrides[code] === 'number' && overrides[code] >= 0) {
    return overrides[code];
  }
  const found = US_STATES.find((s) => s.code === code);
  return found ? found.defaultTaxRate : fallback;
}
