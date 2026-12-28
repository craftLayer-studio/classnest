/** Made-up sheet for the demo institute: two sisters, a student who is already here and a phone number that Excel broke. */
export const SAMPLE_SHEET = [
  ['S.No', 'Student Name', "Father's Name", 'Mobile No', 'Class', 'Adm No', 'Date of Admission', 'Total Fee', 'Paid', 'Aadhaar No'],
  ['1', 'Naina Solanki', 'Mahesh Solanki', '98270 50001', 'Class 10', 'S-101', '5/4/2026', '36,000', '24,000', '0000 0000 0000'],
  ['2', 'Pihu Solanki', 'Mahesh Solanki', '98270 50001', 'Class 8', 'S-102', '5/4/2026', '24,000', '24,000', '0000 0000 0000'],
  ['3', 'Aarav Sharma', 'Sunil Sharma', '98270 00105', 'Class 10', 'S-103', '7/4/2026', '36,000', '36,000', '0000 0000 0000'],
  ['4', 'Harsh Bairagi', 'Dilip Bairagi', '9.82705E+09', 'Class 12', 'S-104', '7/4/2026', '48,000', '12,000', '0000 0000 0000'],
  ['5', 'Tara Bhadoriya', 'Ajay Bhadoriya', '+91 98270-50004', 'Class 12', 'S-105', '12-Apr-26', '48,000', '30,000', '0000 0000 0000'],
  ['6', 'Yuvan Joshi', 'Nitin Joshi', '098270 50005', 'Class 8', 'S-106', '15/4/26', '₹24,000', '₹14,000', '0000 0000 0000'],
]
  .map(r => r.join('\t'))
  .join('\n');
