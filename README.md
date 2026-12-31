# Expat Tax Compliance Workpaper

Zero-PII demo platform for U.S. expat tax workpapers (FBAR / FinCEN 114, FATCA / Form 8938, Streamlined Foreign Offshore Procedures), integrated with the U.S. Treasury Fiscal Data API and multi-tab ExcelJS export.

## Local Setup
```bash
npm install
npm test
npm run build
npm run dev
cat << 'EOF' > package.json
{
  "name": "expat-tax-workpaper",
  "version": "0.1.0",
  "private": true,
  "scripts": {
    "dev": "next dev",
    "build": "next build",
    "start": "next start",
    "test": "vitest run"
  },
  "dependencies": {
    "exceljs": "^4.4.0",
    "next": "15.1.6",
    "react": "19.0.0",
    "react-dom": "19.0.0",
    "zod": "^3.24.1"
  },
  "devDependencies": {
    "@types/node": "^22.10.5",
    "@types/react": "^19.0.2",
    "@types/react-dom": "^19.0.2",
    "typescript": "^5.7.2",
    "vitest": "^2.1.8"
  }
}
