// AWS Regions where Amazon EVS is offered. To add a Region, add one line here: nothing else changes.
// Fields: code, name, geo (groups the list), i7i (true when the i7i host types are offered there), optIn (true when the Region
// must be enabled in the customer's AWS account first). EVS runs in one Availability Zone per environment, so there are no
// stretched clusters. Source: Amazon EVS User Guide, "Regions" (https://docs.aws.amazon.com/evs/latest/userguide/regions-reference.html):
// r7i is offered in every EVS Region; AWS doesn't list i4i and i7i per Region (aws evs get-versions --region <code> shows an
// account's), so they're assumed available. AWS GovCloud (US) isn't offered. Last verified: 1 Dec 2026.
var EVS_REGIONS_VERIFIED = "1 Dec 2026";
var EVS_REGIONS = [
  { code: "us-east-1", name: "US East (N. Virginia)", geo: "Americas", i7i: true },
  { code: "us-east-2", name: "US East (Ohio)", geo: "Americas", i7i: true },
  { code: "us-west-1", name: "US West (N. California)", geo: "Americas", i7i: true },
  { code: "us-west-2", name: "US West (Oregon)", geo: "Americas", i7i: true },
  { code: "ca-central-1", name: "Canada (Central)", geo: "Americas", i7i: true },
  { code: "ca-west-1", name: "Canada West (Calgary)", geo: "Americas", i7i: true, optIn: true },
  { code: "mx-central-1", name: "Mexico (Central)", geo: "Americas", i7i: true, optIn: true },
  { code: "sa-east-1", name: "South America (São Paulo)", geo: "Americas", i7i: true },
  { code: "eu-central-1", name: "Europe (Frankfurt)", geo: "Europe", i7i: true },
  { code: "eu-central-2", name: "Europe (Zurich)", geo: "Europe", i7i: true, optIn: true },
  { code: "eu-west-1", name: "Europe (Ireland)", geo: "Europe", i7i: true },
  { code: "eu-west-2", name: "Europe (London)", geo: "Europe", i7i: true },
  { code: "eu-west-3", name: "Europe (Paris)", geo: "Europe", i7i: true },
  { code: "eu-south-1", name: "Europe (Milan)", geo: "Europe", i7i: true, optIn: true },
  { code: "eu-south-2", name: "Europe (Spain)", geo: "Europe", i7i: true, optIn: true },
  { code: "eu-north-1", name: "Europe (Stockholm)", geo: "Europe", i7i: true },
  { code: "il-central-1", name: "Israel (Tel Aviv)", geo: "Middle East", i7i: true, optIn: true },
  { code: "ap-south-1", name: "Asia Pacific (Mumbai)", geo: "Asia Pacific", i7i: true },
  { code: "ap-south-2", name: "Asia Pacific (Hyderabad)", geo: "Asia Pacific", i7i: true, optIn: true },
  { code: "ap-southeast-1", name: "Asia Pacific (Singapore)", geo: "Asia Pacific", i7i: true },
  { code: "ap-southeast-2", name: "Asia Pacific (Sydney)", geo: "Asia Pacific", i7i: true },
  { code: "ap-southeast-5", name: "Asia Pacific (Malaysia)", geo: "Asia Pacific", i7i: true, optIn: true },
  { code: "ap-northeast-1", name: "Asia Pacific (Tokyo)", geo: "Asia Pacific", i7i: true },
  { code: "ap-northeast-2", name: "Asia Pacific (Seoul)", geo: "Asia Pacific", i7i: true },
  { code: "ap-northeast-3", name: "Asia Pacific (Osaka)", geo: "Asia Pacific", i7i: true },
  { code: "ap-east-2", name: "Asia Pacific (Taipei)", geo: "Asia Pacific", i7i: true, optIn: true },
];
// "us-east-1" -> "US East (N. Virginia), us-east-1"; anything else (free text from older saved settings) as typed
function regionLabel(code) { const r = EVS_REGIONS.find(x => x.code === code); return r ? `${r.name}, ${r.code}` : (code || ""); }
