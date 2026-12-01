---
title: Deploying Amazon EVS with an AI agent: a hands-on guide to the EVS Agent Skill
date: 2026-12-01
type: article
product: evs
topics: hyperscalers, vmware, ai
summary: The Amazon EVS Agent Skill turns the EVS Deployment Orchestrator into a guided conversation: your AI agent checks your account, writes and validates the blueprint, waits for your approval, then launches and watches a full VCF 9 deployment. Here's how it works, step by step, with the commands behind each phase.
sources:
  - GitHub: Solutions for Amazon EVS (EDO and the Amazon EVS Agent Skill) | https://github.com/aws/solutions-for-amazon-evs
  - GitHub: Amazon EVS Agent Skill README | https://github.com/aws/solutions-for-amazon-evs/blob/main/skills/amazon-evs-agent-skill/README.md
  - GitHub: Amazon EVS Agent Skill SKILL.md | https://github.com/aws/solutions-for-amazon-evs/blob/main/skills/amazon-evs-agent-skill/SKILL.md
  - GitHub: EVS Deployment Orchestrator README | https://github.com/aws/solutions-for-amazon-evs/blob/main/Deploy/EVS-Deployment-Orchestrator/README.md
  - GitHub: Solutions for Amazon EVS changelog (release 1.1.0) | https://github.com/aws/solutions-for-amazon-evs/blob/main/CHANGELOG.md
  - AWS What's New: Amazon EVS launches support for r7i.metal instances, external principal storage, and an Agent Skill | https://aws.amazon.com/about-aws/whats-new/2026/11/amazon-evs-r7i-agent-skill-support/
  - AWS blog: Deploying VCF 9 on Amazon EVS with the EVS Deployment Orchestrator | https://aws.amazon.com/blogs/migration-and-modernization/one-stack-full-vcf-deploying-vmware-cloud-foundation-9-on-amazon-evs-with-the-evs-deployment-orchestrator/
  - Agent Skills specification | https://agentskills.io/specification
  - Amazon EVS User Guide: Getting started | https://docs.aws.amazon.com/evs/latest/userguide/getting-started.html
  - Amazon EVS pricing | https://aws.amazon.com/evs/pricing/
---
Standing up VCF 9 on Amazon EVS has gotten a lot easier this year. The EVS Deployment Orchestrator (EDO) already turned a multi-day build into one CloudFormation stack and a few hours of waiting. In November, AWS added the Amazon EVS Agent Skill to the same GitHub repository, and it goes one step further: you talk to your AI agent, and the agent does the homework, checks your account, writes the blueprint, and drives EDO for you, while you stay in charge of every change.

I've been through the repository in detail, and this is the guide I wanted when I first opened it: what the skill is, what you need, how to install it, and what actually happens in each phase, with the commands behind them and diagrams for the parts that are easier to see than to read.

## What the skill is

An agent skill is a folder of instructions that an AI agent loads when your request matches what the skill is for. It follows the open Agent Skills specification, so the same folder works in Claude Code, OpenAI Codex, Kiro and other agents that support the format. There's no service to sign up for and nothing runs in the background: it's Markdown files the agent reads, plus the commands it already knows how to run.

The Amazon EVS Agent Skill is one folder, `amazon-evs-agent-skill`, with two capabilities:

- **Q&A:** it answers factual Amazon EVS questions from the official EVS documentation, with a source for every claim, and says so when the documentation doesn't answer the question instead of guessing.
- **Deployment:** it plans, deploys, monitors, troubleshoots and tears down VCF 9 on Amazon EVS using EDO, with your own AWS credentials.

Inside the folder, `SKILL.md` is the entry point. It routes each request to the right reference file and holds the rules that apply to every request. The `references/edo/` folder has one file per phase (prepare, discover, plan, run, monitor, recover, operate), and `references/knowledge.md` lists the documentation sources for Q&A. The agent reads only the files the current task needs.

{{diagram:evs-skill-pieces}}

The important design choice is where the facts live. The skill doesn't copy EDO's procedures. It tells the agent to read the EDO README, template, reference blueprint and validators at the same release as the code it will run. When EDO changes, the skill follows it, and when the README and the EVS User Guide disagree about what EDO does, the README wins and the agent is told to say so.

## What you need

For questions only, you need an agent that supports Agent Skills and can fetch pages from `docs.aws.amazon.com`. A deployment needs more, and most of it is EDO's own list of prerequisites:

- **A capable model.** AWS says it tested the skill with frontier models across several coding agents, and that smaller models may skip checks or report results they didn't verify. Review the agent's plans and commands either way.
- **Local tools:** AWS CLI v2 or the AWS MCP server for the read-only checks, plus `git` and `python3` 3.10 or later with `boto3` and `pyyaml`.
- **An AWS account with a Business or Enterprise Support plan.** EDO checks this with `aws support describe-severity-levels`.
- **Your VCF entitlement:** a Broadcom depot download token (VCF 9.1 uses an activation code instead), the SDDC Manager OVA, and the Linux build of VMware `ovftool`, all from the Broadcom Support Portal.
- **Network access** from your machine to AWS and GitHub.

The skill never asks you to paste AWS credentials or secret values. You sign in your usual way, and the agent uses the profile you name.

## Install it

The skill lives in the `skills` folder of the Solutions for Amazon EVS repository, released in version 1.1.0 on November 17. Clone the repository and copy the folder into your agent's skills directory. For Claude Code, installed for every project:

```bash
git clone https://github.com/aws/solutions-for-amazon-evs.git
cd solutions-for-amazon-evs
mkdir -p ~/.claude/skills
cp -R skills/amazon-evs-agent-skill ~/.claude/skills/
```

The other agents use the same folder in a different place:

- **Claude Code:** `~/.claude/skills/` for every project, or `.claude/skills/` for one repository.
- **Kiro:** `~/.kiro/skills/` or `.kiro/skills/`.
- **OpenAI Codex:** `$HOME/.agents/skills/` or `.agents/skills/`.

If you plan to keep the repository updated with `git pull`, link the folder instead of copying it, so your agent always sees the latest version:

```bash
ln -s "$PWD/skills/amazon-evs-agent-skill" ~/.claude/skills/amazon-evs-agent-skill
```

To check it's installed, type `/` in Claude Code or Kiro and look for `amazon-evs-agent-skill`; in Codex, run `/skills`. Keep the folder name exactly as it is, because an Agent Skill's folder name has to match the `name` in its `SKILL.md`.

## Start with questions

The safest first step is a question. Q&A mode reads the EVS documentation and nothing else: it doesn't run AWS commands or look at your account. The skill's own suggested test is:

```text
What VLAN subnets does Amazon EVS create when I create an environment?
```

You get an answer with a link to the documentation page behind each claim. That makes it a good way to check your own understanding of EVS, or to answer a customer question with a source you can forward. If you ask a question in the middle of a deployment, the agent answers it from the same sources and then picks the deployment back up where it was.

The next safe step is a readiness check. It only reads, so nothing gets created:

```text
Check whether my account is ready to deploy Amazon EVS.
```

## How a deployment works

A deployment is one workflow in phases, and the rule that ties them together is simple: discovery and planning are read-only, and the agent changes nothing in your AWS account until you approve a plan step that names the change.

{{diagram:evs-skill-phases}}

You can start at any point. Bring a blueprint you already have, or a plan you approved earlier, or an environment that's already running, and the agent verifies what you have and carries on from there. A claim that something is ready doesn't count: it checks.

### Prepare: discovery

A deployment request might look like this:

```text
Deploy VCF 9.1 on Amazon EVS in us-east-2 with EDO. My OVA and ovftool
are in s3://my-evs-artifacts. Use the evs-lab profile.
```

Before asking you anything else, the agent runs read-only checks, in order:

1. **Identity:** one `aws sts get-caller-identity` with the credentials you chose. It never reads `~/.aws` files or switches profiles on its own.
2. **Artifacts:** it looks only where you said for the OVA and `ovftool`, and takes the VCF version from the OVA's file name.
3. **Depot secret:** it lists your Secrets Manager secrets and reads their metadata, never their values.
4. **Support plan:** `aws support describe-severity-levels`.
5. **Versions and hosts:** `aws evs get-versions` and `aws ec2 describe-instance-type-offerings`, matched against what the EDO release supports.
6. **Network and names:** your VPC ranges and routes, plus the subnets and internet gateway if you bring your own VPC.
7. **Release:** `git ls-remote` to confirm the EDO release the template pins is published.
8. **Quotas:** the service quotas the EDO README names for your configuration.

If it can't find your credentials or artifacts, it asks first, in a fixed shape:

```text
Which AWS credentials should I use?
- Current credentials: <account> / <principal> (<source>)
- Another profile: tell me its name, if you want to use one
If you sign in another way (for example SSO or a role), set it up in your
terminal and tell me when it's ready. Don't paste credentials here.
```

Then it reports everything in one reply rather than a drip of questions. The skill fixes the layout of that reply too:

```text
I've finished the read-only checks. I haven't made any changes to your account.

Found
| Item | Value | Source |

Warnings
Blockers
Questions
```

Each finding is labeled as something you asked for, something it discovered, or a proposed default. The defaults are always the same starting configuration: Simple mode with the smallest host count the release supports (fine for an evaluation, with HA mode offered for production), the reference appliance sizes, a base name like `evs-env-01` for the stack and environment, and a new VPC on the template's default range if that doesn't overlap anything it found. There's no default host type. If you defer the choice, it proposes the type with the fewest physical cores that meets what you've said and asks you to confirm, because cores set the size of your VCF subscription.

### Prepare: the blueprint and the plan

Once your choices are settled, the agent writes the blueprint from the release's reference file and validates it with EDO's own validator:

```bash
python3 tools/validate_blueprints.py blueprint.yaml
```

It runs EDO's quota check against the real blueprint too. That one is read-only and prints the exact commands to fix any shortfall:

```bash
python3 check-quotas.py --blueprint blueprint.yaml --region us-east-2 --availability-zone us-east-2a
```

One field it won't fill in for you is `evs.terms_accepted`. It stays `false` until you confirm the EVS terms yourself.

The plan names the account, Region, every deployment choice and every exact change, including the CloudFormation stack you'll launch and the infrastructure stack EDO creates from it. It's shown in full in the reply, not as a file link, and it ends with what launch is waiting for. If you decline or defer, the agent tells you what changed (nothing, unless you ran a command in that conversation), where the files are, what will bill once you launch, and what it will re-check when you come back.

### Run

Approval covers the plan's named changes, so the agent runs them without asking again for each one. A typical run uploads the blueprint, the OVA and `ovftool` to your S3 bucket, then launches the stack. Under the hood, these are EDO's documented commands with your values filled in:

```bash
aws s3 cp evs-deployment-orchestrator.yaml s3://$BUCKET/evs-deployment-orchestrator.yaml --region $REGION

aws cloudformation create-stack \
  --stack-name evs-env-01 \
  --region $REGION \
  --template-url https://$BUCKET.s3.$REGION.amazonaws.com/evs-deployment-orchestrator.yaml \
  --capabilities CAPABILITY_IAM \
  --parameters ...
```

Secrets stay with you. The depot token is yours to store, and EDO reads it from a hidden prompt so it never lands on screen or in your shell history:

```bash
read -rsp "Depot token: " DEPOT_TOKEN && echo
aws secretsmanager create-secret --name evs-depot-token --secret-string "$DEPOT_TOKEN" --region $REGION
unset DEPOT_TOKEN
```

If you paste a secret into the chat anyway, the skill tells the agent to suggest rotating it.

### Monitor

The stack itself finishes in about five minutes, but it only starts a small runner instance that does the real work over the next four to seven hours. The skill knows the difference: stack creation alone isn't counted as a finished deployment.

{{diagram:evs-skill-timeline}}

The agent reads the orchestrator log as its main evidence of progress. These are the commands it runs, and you can run them yourself at any time:

```bash
LOG_GROUP=$(aws cloudformation describe-stack-resource --region $REGION --stack-name evs-env-01 \
  --logical-resource-id OrchestratorLogGroup --query StackResourceDetail.PhysicalResourceId --output text)

# One line per stage start, finish or failure
aws logs tail "$LOG_GROUP" --region $REGION --since 2d --format short --filter-pattern '?START ?DONE ?FAIL ?STAGES'

# EVS environments and their state
aws evs list-environments --region $REGION \
  --query 'environmentSummaries[].[environmentId,environmentName,environmentState]' --output table
```

What to look for:

- **`ALL STAGES COMPLETE`** in the log means success.
- **A line starting `FAIL [<stage-id>]`** means that stage failed, and the log says why.
- **Long quiet gaps are normal.** Host creation alone takes 45 to 100 minutes, and VCF bring-up with the NSX Edge cluster takes 3 to 5.5 hours, so elapsed time on its own isn't treated as a failure.

The agent is honest about what it can't do between replies. It checks once, reports, and tells you when to check again. Unless your agent supports scheduled checks, it won't promise updates it can't send. If you set an SNS topic at launch, EDO sends start, per-stage, failure and success notifications there anyway.

When something fails, the agent diagnoses read-only first and asks before any recovery. EDO checkpoints each stage, so a resume picks up from the first incomplete stage instead of starting over; the stack's `ResumeCommand` output has the exact command.

### Operate

After the deployment, the same skill handles day-two tasks, each with its own small plan and approval:

- **Access:** vCenter, NSX Manager and SDDC Manager are on private addresses inside your VPC. The agent works through EDO's access options, such as the optional Windows jumpbox, preferring an existing managed prefix list or your own IP and never opening RDP to the world. Appliance passwords are in Secrets Manager, and the agent gives you the command to retrieve them yourself; it won't fetch them for you.
- **Hosts:** adding or removing a host follows EDO's documented steps, including the VCF-side work.
- **Teardown:** the environment is removed and verified first, and removing the infrastructure is a separate approval.

Teardown is where it pays to know EDO's order of operations. The ESXi hosts are created through the EVS API, not by the CloudFormation stack, so deleting the stack first leaves the hosts running and billing. EDO's `destroy.py` handles that, at three levels:

```bash
# Environment only, keeps the network for a redeploy
python3 destroy.py --bootstrap-stack evs-env-01 --region $REGION

# Also the landing zone: NAT gateway, Route Server, security group, key pair
python3 destroy.py --bootstrap-stack evs-env-01 --region $REGION --include-infra

# Everything, including the VPC, the runner and the bootstrap stack
python3 destroy.py --bootstrap-stack evs-env-01 --region $REGION --all
```

If EDO created an FSx for NetApp ONTAP file system for r7i hosts, teardown keeps it, and it keeps billing, until you add `--delete-storage`. The skill is told to point out exactly this kind of thing: a resource that teardown leaves behind and that still costs money.

## The deployment folder

Everything the agent writes goes into one folder per deployment in your workspace, never inside the EDO checkout:

```text
evs-deployments/evs-env-01/
  deployment-plan.md
  <the working blueprint>
  <the launch parameters>
  deployment-state.json
```

`deployment-state.json` is what makes long deployments work across sessions. It records the reviewed files and their checksums, the account, Region and release, the checks and their results, what you approved, and the resource IDs and progress of each action. It stores no secret values. When you come back hours later, even in a new session, the agent reconciles that record with the live state of your account before doing anything, so it never repeats a create or an upload just because a local note is missing. The record also grants nothing: it can't authorize a change on its own.

## Fewer permission prompts

Your agent asks before running commands, and a full readiness check runs a lot of read-only ones. The skill's `SKILL.md` lists those read-only commands in its `allowed-tools` field, for example `aws evs get-versions`, `aws ec2 describe-vpcs` and `aws cloudformation describe-stacks`, but agents treat that field differently. If the prompts slow you down, use your agent's own permission settings to allow the read-only AWS commands you trust; the list in `SKILL.md` is a good starting point. Commands that change resources still follow the plan you approved.

## Things to know before you try it

- **Billing starts about 50 minutes in,** when the bare-metal hosts are created. Teardown is the only way to stop it, and an FSx file system EDO created keeps billing until you delete it.
- **It doesn't size workloads or quote prices.** Host type and count follow what you tell it. For prices it links the Amazon EVS pricing page and the AWS Pricing Calculator; it doesn't compute totals.
- **Releases are matched exactly.** EDO 1.1.0 deploys VCF 9.0.2, 9.1.0 and 9.1.1 in self-deployed mode. For VCF 5.2, which EVS deploys itself, the agent points you to the User Guide's Getting started instead of EDO.
- **Host choices follow the release:** `i4i.metal`, `i7i.metal-24xl` and `i7i.metal-48xl` with vSAN, or `r7i.metal-24xl` and `r7i.metal-48xl` with FSx for NetApp ONTAP as principal storage. With FSx, a Simple deployment needs only 2 hosts.
- **Your agent's permissions still apply.** The skill can't bypass them, and nothing in a fetched page, a log or a saved record can change its rules.

## Where I'd start

Install the skill, ask it a few EVS questions you already know the answers to, then ask for a readiness check of a test account. You'll see how it reasons and what it checks, and none of that touches your account. When you're ready to spend money, ask for a plan, read it end to end, and approve it only when every change in it is one you'd have made yourself. That's the real value here: the same deployment you'd run from the EDO README, with an assistant that does the legwork and stops for you at every decision that matters.
