---
title: Azure VMware Solution can use Entra ID for vCenter sign-in
date: 2026-03-01
type: update
product: avs
topics: hyperscalers, vmware
sources:
  - Microsoft Learn: What's new in Azure VMware Solution | https://learn.microsoft.com/en-us/azure/azure-vmware/azure-vmware-solution-platform-updates
  - Microsoft Learn: Set an external identity source for vCenter Server | https://learn.microsoft.com/en-us/azure/azure-vmware/configure-identity-source-vcenter
---
Microsoft Entra ID is now generally available as an external identity source for vCenter on Azure VMware Solution. Until now, named admin accounts in vCenter meant Windows Server Active Directory over LDAPS. That required domain controllers the private cloud could reach, DNS forwarding, and LDAPS certificates kept valid.

Entra ID works by federation over OIDC, which vSphere supports from 8.0 U2. vCenter doesn't handle or store passwords. It trusts the sign-in that Entra ID has already validated. In practice, the MFA and Conditional Access policies you already apply in Entra cover vCenter logins too, and sign-in auditing sits in one place. There's nothing extra to deploy.

Because AVS is a managed service, the CloudAdmin role doesn't have the vCenter privilege to manage identity providers itself. You do it with Run Commands in the Azure portal. One command gives CloudAdmin the VcIdentityProviders.Manage privilege, and Remove-AVSIdentityProviderEntraId takes the Entra ID configuration out again. LDAPS is still supported, and you can use either.

The built-in local CloudAdmin account is meant only as a break-glass account, not for daily work or integrations. If your team still signs in to vCenter with it, or with shared accounts, this is the simplest way to give everyone a named, MFA-protected login. Check your Conditional Access policies against your admin group before you switch, and keep the CloudAdmin credentials somewhere safe for emergencies.
