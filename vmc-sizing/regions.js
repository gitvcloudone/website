// AWS regions where VMware Cloud on AWS is offered. To add a region, add one line here: nothing else changes.
// Fields: code, name, geo (groups the list), i7i (true when Broadcom lists i7i.metal-24xl there), noStretch (true when the region
// doesn't support stretched clusters), optIn (true when the region must be enabled in the customer's AWS account first).
// Source: Broadcom TechDocs, "AWS Region and Availability Zone Support" for VMware Cloud on AWS (last updated 5 Aug 2026):
// https://techdocs.broadcom.com/us/en/vmware-cis/cloud/vmware-cloud-on-aws/SaaS/vmware-cloud-on-aws-getting-started/regions-grid.html
// i7i regions: Broadcom's i7i.metal-24xl announcement (1 Apr 2026):
// https://blogs.vmware.com/cloud-foundation/2026/04/01/vmware-cloud-aws-i7i-metal-24xl-instance/
// AWS GovCloud (US) is a separate service (VMware Cloud on AWS GovCloud) and isn't listed. Last verified: 29 Nov 2026.
var VMC_REGIONS_VERIFIED = "29 Nov 2026";
// The VMC SDDC version this sizer follows (limits, host types, features): the latest in Broadcom's VMware Cloud on AWS release notes.
// Update it with each SDDC release: https://techdocs.broadcom.com/us/en/vmware-cis/cloud/vmware-cloud-on-aws/SaaS/vmware-cloud-on-aws-release-notes.html
var VMC_SDDC_VERSION = { version: "1.26v5", released: "23 Nov 2026" };
var VMC_REGIONS = [
  { code: "us-east-1", name: "US East (N. Virginia)", geo: "Americas", i7i: true },
  { code: "us-east-2", name: "US East (Ohio)", geo: "Americas", i7i: true },
  { code: "us-west-1", name: "US West (N. California)", geo: "Americas", i7i: true, noStretch: true },
  { code: "us-west-2", name: "US West (Oregon)", geo: "Americas", i7i: true },
  { code: "ca-central-1", name: "Canada (Central)", geo: "Americas", i7i: true },
  { code: "sa-east-1", name: "South America (São Paulo)", geo: "Americas" },
  { code: "eu-west-1", name: "Europe (Ireland)", geo: "Europe", i7i: true },
  { code: "eu-west-2", name: "Europe (London)", geo: "Europe", i7i: true },
  { code: "eu-west-3", name: "Europe (Paris)", geo: "Europe" },
  { code: "eu-central-1", name: "Europe (Frankfurt)", geo: "Europe", i7i: true },
  { code: "eu-central-2", name: "Europe (Zurich)", geo: "Europe", optIn: true },
  { code: "eu-north-1", name: "Europe (Stockholm)", geo: "Europe", i7i: true },
  { code: "eu-south-1", name: "Europe (Milan)", geo: "Europe", i7i: true },
  { code: "me-south-1", name: "Middle East (Bahrain)", geo: "Middle East and Africa", i7i: true, optIn: true },
  { code: "af-south-1", name: "Africa (Cape Town)", geo: "Middle East and Africa", optIn: true },
  { code: "ap-southeast-1", name: "Asia Pacific (Singapore)", geo: "Asia Pacific", i7i: true },
  { code: "ap-southeast-2", name: "Asia Pacific (Sydney)", geo: "Asia Pacific", i7i: true },
  { code: "ap-southeast-4", name: "Asia Pacific (Melbourne)", geo: "Asia Pacific", i7i: true, optIn: true },
  { code: "ap-northeast-1", name: "Asia Pacific (Tokyo)", geo: "Asia Pacific", i7i: true },
  { code: "ap-northeast-2", name: "Asia Pacific (Seoul)", geo: "Asia Pacific", i7i: true },
  { code: "ap-northeast-3", name: "Asia Pacific (Osaka)", geo: "Asia Pacific", i7i: true, optIn: true },
  { code: "ap-south-1", name: "Asia Pacific (Mumbai)", geo: "Asia Pacific", i7i: true },
  { code: "ap-south-2", name: "Asia Pacific (Hyderabad)", geo: "Asia Pacific", i7i: true, optIn: true },
  { code: "ap-east-1", name: "Asia Pacific (Hong Kong)", geo: "Asia Pacific", optIn: true },
];
// "us-east-1" -> "US East (N. Virginia), us-east-1"; anything else (free text from older saved settings) as typed
function regionLabel(code) { const r = VMC_REGIONS.find(x => x.code === code); return r ? `${r.name}, ${r.code}` : (code || ""); }
