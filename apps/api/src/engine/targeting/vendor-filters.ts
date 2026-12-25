import { industries } from "@huglead/shared/constants";
import { countriesIn } from "./countries.js";

export const VENDOR_INDUSTRIES = [
  "Accounting",
  "Advertising Services",
  "Architecture and Planning",
  "Automotive",
  "Banking",
  "Business Consulting and Services",
  "Computer and Network Security",
  "Computer Games",
  "Construction",
  "Consumer Services",
  "Design Services",
  "E-Learning Providers",
  "Education",
  "Entertainment Providers",
  "Events Services",
  "Facilities Services",
  "Financial Services",
  "Food and Beverage Services",
  "Government Administration",
  "Higher Education",
  "Hospitality",
  "Hospitals and Health Care",
  "Human Resources Services",
  "Insurance",
  "IT Services and IT Consulting",
  "Law Practice",
  "Legal Services",
  "Manufacturing",
  "Marketing Services",
  "Media Production",
  "Medical Practices",
  "Non-profit Organizations",
  "Online and Mail Order Retail",
  "Professional Training and Coaching",
  "Public Relations and Communications Services",
  "Real Estate",
  "Restaurants",
  "Retail",
  "Software Development",
  "Staffing and Recruiting",
  "Technology, Information and Internet",
  "Telecommunications",
  "Transportation, Logistics, Supply Chain and Storage",
  "Travel Arrangements",
  "Wellness and Fitness Services",
  "Wholesale",
] as const;

export const VENDOR_COMPANY_SIZES = [
  "1_10",
  "11_50",
  "51_200",
  "201_500",
  "501_1000",
  "1001_5000",
  "5001_10000",
  "10001",
] as const;

type VendorIndustry = (typeof VENDOR_INDUSTRIES)[number];

const MAX_LOCATIONS = 10;
const NO_COUNTERPART: readonly VendorIndustry[] = [];

const VENDOR_NAMES: Readonly<Record<(typeof industries)[number], readonly VendorIndustry[]>> = {
  "Accounting and finance": ["Accounting", "Banking", "Financial Services"],
  "Advertising and marketing": [
    "Advertising Services",
    "Marketing Services",
    "Public Relations and Communications Services",
  ],
  "Agriculture and food": NO_COUNTERPART,
  "Architecture and construction": ["Architecture and Planning", "Construction"],
  "Arts and entertainment": ["Entertainment Providers"],
  Automotive: ["Automotive"],
  Consulting: ["Business Consulting and Services"],
  "Consumer goods": NO_COUNTERPART,
  Design: ["Design Services"],
  "E-commerce and retail": ["Retail", "Online and Mail Order Retail", "Wholesale"],
  Education: [
    "Education",
    "Higher Education",
    "E-Learning Providers",
    "Professional Training and Coaching",
  ],
  "Energy and environment": NO_COUNTERPART,
  Healthcare: ["Hospitals and Health Care", "Medical Practices"],
  "Hospitality and travel": [
    "Hospitality",
    "Restaurants",
    "Food and Beverage Services",
    "Travel Arrangements",
  ],
  "HR and recruiting": ["Human Resources Services", "Staffing and Recruiting"],
  Insurance: ["Insurance"],
  "IT services": ["IT Services and IT Consulting", "Computer and Network Security"],
  Legal: ["Law Practice", "Legal Services"],
  "Logistics and transport": ["Transportation, Logistics, Supply Chain and Storage"],
  Manufacturing: ["Manufacturing"],
  "Media and publishing": NO_COUNTERPART,
  Nonprofit: ["Non-profit Organizations"],
  "Real estate": ["Real Estate"],
  Software: ["Software Development", "Technology, Information and Internet"],
  "Sports and fitness": NO_COUNTERPART,
  Telecommunications: ["Telecommunications"],
  Other: NO_COUNTERPART,
};

export function vendorIndustries(chosen: readonly string[]): string[] {
  const names = industries
    .filter((industry) => chosen.includes(industry))
    .map((industry) => VENDOR_NAMES[industry]);

  return names.includes(NO_COUNTERPART) ? [] : [...new Set(names.flat())];
}

export function vendorCompanySizes(chosen: readonly string[]): string[] {
  const codes = chosen.map((size) => size.replace("-", "_").replace("+", ""));
  return VENDOR_COMPANY_SIZES.filter((code) => codes.includes(code));
}

export function vendorLocations(chosen: readonly string[]): string[] {
  const countries = chosen.map((location) => countriesIn(location).map(({ name }) => name));
  const longest = Math.max(0, ...countries.map(({ length }) => length));
  const inTurns = Array.from({ length: longest }, (_, turn) =>
    countries.flatMap((names) => names[turn] ?? []),
  );

  return [...new Set(inTurns.flat())].slice(0, MAX_LOCATIONS);
}
