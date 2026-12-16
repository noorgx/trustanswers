"""Writes docs/diagrams/architecture.drawio (9 pages). Run: python scripts/generate_diagrams.py
Export: draw.io -x -f png -p <page, from 1> -o docs/diagrams/<n>.png docs/diagrams/architecture.drawio
"""

import pathlib
from xml.sax.saxutils import escape

OUT = pathlib.Path(__file__).resolve().parent.parent / "docs" / "diagrams" / "architecture.drawio"

# One color meaning on every page
OURS = "#1971C2"  # built in this repo
EXT = "#E8590C"  # outside systems and people's tools
DATA = "#2B8A3E"  # data stores, queues, caches
INFRA = "#495057"  # hosting, CI, network
RED = "#C92A2A"  # failure path
GREY = "#868E96"
FILL = {OURS: "#E7F5FF", EXT: "#FFF4E6", DATA: "#EBFBEE", INFRA: "#F1F3F5", RED: "#FFF5F5"}

# AWS architecture icon colors (official categories)
AWS_COMPUTE = "#ED7100"
AWS_DB = "#C925D1"
AWS_STORAGE = "#7AA116"
AWS_NET = "#8C4FFF"
AWS_SEC = "#DD344C"
AWS_MGMT = "#E7157B"
AWS_APP = "#E7157B"


class Page:
    def __init__(self, key, name, w=1500, h=900):
        self.key, self.name, self.w, self.h = key, name, w, h
        self.cells, self.n = [], 1

    def id(self):
        self.n += 1
        return f"{self.key}{self.n}"

    def add(self, style, value="", x=0, y=0, w=120, h=60, parent="1", edge=False, src=None, tgt=None, points=None):
        cid = self.id()
        a = f'id="{cid}" value="{escape(value, {chr(34): "&quot;"})}" style="{style}" parent="{parent}"'
        if edge:
            a += ' edge="1"' + (f' source="{src}"' if src else "") + (f' target="{tgt}"' if tgt else "")
            pts = ""
            if points:
                pts = '<Array as="points">' + "".join(f'<mxPoint x="{px}" y="{py}"/>' for px, py in points) + "</Array>"
            geo = f'<mxGeometry relative="1" as="geometry">{pts}</mxGeometry>'
        else:
            a += ' vertex="1"'
            geo = f'<mxGeometry x="{x}" y="{y}" width="{w}" height="{h}" as="geometry"/>'
        self.cells.append(f"<mxCell {a}>{geo}</mxCell>")
        return cid

    def title(self, text, sub=""):
        self.add("text;html=1;fontSize=20;fontStyle=1;align=left;verticalAlign=middle;", text, 40, 16, 1000, 32)
        if sub:
            self.add("text;html=1;fontSize=12;fontColor=#495057;align=left;verticalAlign=middle;", sub, 40, 46, 1300, 22)

    def box(self, label, x, y, w, h, color, bold=False, size=12):
        return self.add(
            f"rounded=1;arcSize=8;html=1;whiteSpace=wrap;fillColor={FILL.get(color, '#FFFFFF')};strokeColor={color};"
            f"strokeWidth=1.5;fontSize={size};{'fontStyle=1;' if bold else ''}",
            label,
            x,
            y,
            w,
            h,
        )

    def db(self, label, x, y, w=120, h=74, color=DATA):
        return self.add(
            f"shape=cylinder3;boundedLbl=1;backgroundOutline=1;size=10;html=1;whiteSpace=wrap;fillColor={FILL[color]};"
            f"strokeColor={color};strokeWidth=1.5;fontSize=11;",
            label,
            x,
            y,
            w,
            h,
        )

    def queue(self, label, x, y, w=150, h=48):
        return self.add(
            f"shape=mxgraph.basic.layered_rect;dx=8;html=1;whiteSpace=wrap;fillColor={FILL[DATA]};strokeColor={DATA};"
            "strokeWidth=1.5;fontSize=11;",
            label,
            x,
            y,
            w,
            h,
        )

    def redis(self, label, x, y, size=54):
        # Official Redis logo shape from the draw.io "mscae" / "cisco" set is not stable; use the AWS ElastiCache icon.
        return self.aws("elasticache_for_redis", label, x, y, AWS_DB, size)

    def group(self, label, x, y, w, h, color, dashed=True):
        return self.add(
            f"rounded=1;arcSize=3;html=1;fillColor=none;{'dashed=1;' if dashed else ''}strokeColor={color};strokeWidth=2;"
            f"verticalAlign=top;align=left;spacingLeft=10;spacingTop=4;fontStyle=1;fontColor={color};fontSize=12;",
            label,
            x,
            y,
            w,
            h,
        )

    def aws_group(self, kind, label, x, y, w, h, stroke, dashed=False):
        icons = {
            "cloud": "group_aws_cloud_alt",
            "region": "group_region",
            "vpc": "group_vpc2",
            "public": "group_security_group",
            "private": "group_security_group",
            "az": None,
        }
        icon = icons.get(kind)
        style = (
            f"points=[];outlineConnect=0;html=1;whiteSpace=wrap;fontSize=12;fontStyle=1;container=1;collapsible=0;"
            f"recursiveResize=0;shape=mxgraph.aws4.group;grIcon=mxgraph.aws4.{icon};strokeColor={stroke};fillColor=none;"
            f"verticalAlign=top;align=left;spacingLeft=30;fontColor={stroke};{'dashed=1;' if dashed else 'dashed=0;'}"
            if icon
            else f"rounded=0;html=1;fillColor=none;dashed=1;strokeColor={stroke};verticalAlign=top;align=center;fontColor={stroke};fontSize=12;fontStyle=1;"
        )
        return self.add(style, label, x, y, w, h)

    def aws(self, res, label, x, y, color, size=54):
        return self.add(
            f"sketch=0;outlineConnect=0;fontColor=#232F3E;gradientColor=none;fillColor={color};strokeColor=#ffffff;dashed=0;"
            f"verticalLabelPosition=bottom;verticalAlign=top;align=center;html=1;fontSize=11;fontStyle=0;aspect=fixed;"
            f"shape=mxgraph.aws4.resourceIcon;resIcon=mxgraph.aws4.{res};labelBackgroundColor=#FFFFFF;",
            label,
            x,
            y,
            size,
            size,
        )

    def person(self, label, x, y):
        return self.add(
            "shape=umlActor;verticalLabelPosition=bottom;verticalAlign=top;html=1;outlineConnect=0;fontSize=12;"
            "strokeColor=#343A40;fillColor=#FFFFFF;",
            label,
            x,
            y,
            30,
            56,
        )

    def arrow(self, s, t, label="", color=GREY, dashed=False, points=None, both=False):
        return self.add(
            f"edgeStyle=orthogonalEdgeStyle;rounded=1;html=1;endArrow=block;endFill=1;strokeColor={color};strokeWidth=1.5;"
            f"fontSize=10;labelBackgroundColor=#FFFFFF;{'dashed=1;' if dashed else ''}{'startArrow=block;startFill=1;' if both else ''}",
            label,
            edge=True,
            src=s,
            tgt=t,
            points=points,
        )

    def line(self, s, t, label=""):
        return self.add(
            f"endArrow=none;html=1;strokeColor={GREY};fontSize=10;labelBackgroundColor=#FFFFFF;", label, edge=True, src=s, tgt=t
        )

    def text(self, label, x, y, w=300, h=24, size=11, bold=False, color="#212529", align="left"):
        return self.add(
            f"text;html=1;whiteSpace=wrap;align={align};verticalAlign=middle;fontSize={size};fontColor={color};"
            f"{'fontStyle=1;' if bold else ''}",
            label,
            x,
            y,
            w,
            h,
        )

    def legend(self, x, y):
        self.text("Legend", x, y, 120, 20, 12, True)
        for i, (c, t) in enumerate(
            [
                (OURS, "Built in this repo"),
                (EXT, "Outside system / user tool"),
                (DATA, "Data store / queue / cache"),
                (INFRA, "Hosting / CI / network"),
                (RED, "Failure path"),
            ]
        ):
            self.add(f"rounded=1;html=1;fillColor={FILL[c]};strokeColor={c};strokeWidth=1.5;", "", x, y + 26 + i * 22, 16, 14)
            self.text(t, x + 24, y + 21 + i * 22, 190, 22, 11)

    def table(self, title, fields, x, y, color=DATA, w=240):
        h = 26 + 16 * len(fields)
        cid = self.add(
            f"swimlane;fontStyle=1;startSize=26;fillColor={FILL.get(color, '#fff')};strokeColor={color};html=1;fontSize=12;",
            title,
            x,
            y,
            w,
            h,
        )
        self.add(
            "text;html=1;align=left;verticalAlign=top;spacingLeft=6;fontSize=10;whiteSpace=wrap;",
            "<br>".join(fields),
            0,
            26,
            w,
            h - 26,
            parent=cid,
        )
        return cid

    def az(self, path, label, x, y, size=50):
        return self.add(
            f"image;aspect=fixed;html=1;points=[];align=center;fontSize=11;image=img/lib/azure2/{path}.svg;"
            "verticalLabelPosition=bottom;verticalAlign=top;labelBackgroundColor=#FFFFFF;",
            label,
            x,
            y,
            size,
            size,
        )

    def phone(self, label, x, y, color=OURS):
        return self.add(
            f"shape=mxgraph.android.phone2;strokeWidth=2;html=1;fillColor={FILL[color]};strokeColor={color};"
            "verticalLabelPosition=bottom;verticalAlign=top;fontSize=11;whiteSpace=wrap;",
            label,
            x,
            y,
            50,
            90,
        )

    def state(self, label, x, y, color=OURS, w=150, h=50):
        return self.add(
            f"rounded=1;arcSize=30;html=1;whiteSpace=wrap;fillColor={FILL[color]};strokeColor={color};fontSize=11;",
            label,
            x,
            y,
            w,
            h,
        )

    def dot(self, x, y):
        return self.add("ellipse;html=1;fillColor=#212529;strokeColor=none;", "", x, y, 20, 20)

    def xml(self):
        edges = [c for c in self.cells if 'edge="1"' in c]
        others = [c for c in self.cells if 'edge="1"' not in c]
        body = '<mxCell id="0"/><mxCell id="1" parent="0"/>' + "".join(edges + others)
        return (
            f'<diagram id="{self.key}" name="{escape(self.name)}"><mxGraphModel dx="{self.w}" dy="{self.h}" grid="1" gridSize="10" '
            f'guides="1" tooltips="1" connect="1" arrows="1" fold="1" page="1" pageScale="1" pageWidth="{self.w}" '
            f'pageHeight="{self.h}" math="0" shadow="0"><root>{body}</root></mxGraphModel></diagram>'
        )


pages = []


def msg(p, xs, a, b, label, y, color="#212529"):
    p.add(
        f"endArrow=block;endFill=1;html=1;strokeColor={color};fontSize=10;labelBackgroundColor=none;verticalAlign=bottom;fontColor={color};",
        label,
        edge=True,
    )
    p.cells[-1] = p.cells[-1].replace(
        '<mxGeometry relative="1" as="geometry"></mxGeometry>',
        f'<mxGeometry relative="1" as="geometry"><mxPoint x="{xs[a]}" y="{y}" as="sourcePoint"/><mxPoint x="{xs[b]}" y="{y}" as="targetPoint"/></mxGeometry>',
    )


def lifelines(p, cols, top=90, gap=270, x0=60, height=780):
    xs = []
    for i, (n, c) in enumerate(cols):
        x = x0 + i * gap
        xs.append(x + 90)
        p.box(f"<b>{n}</b>", x, top, 180, 40, c)
        p.add(f"line;strokeWidth=1;direction=south;html=1;dashed=1;strokeColor={GREY};", "", x + 89, top + 40, 2, height)
    return xs


# ---------- 1. Context ----------
p = Page("ctx", "1 System context", 1450, 720)
p.title("System context (C4 level 1)", "B2B SaaS: security questionnaires answered from the customer's own policies, approved by people")
owner = p.person("Owner / admin", 60, 140)
rev = p.person("Reviewer", 60, 330)
staff = p.person("Platform admin", 60, 520)
app = p.box("<b>TrustAnswers</b><br>Next.js app + worker<br>orgs, roles, billing, RAG answers", 420, 300, 330, 110, OURS)
stripe = p.box("<b>Stripe Billing</b><br>Checkout, portal, seat quantity,<br>meter events, webhooks", 880, 80, 300, 70, EXT)
claude = p.box("<b>Claude API</b><br>claude-opus-5-5 drafting (production)", 880, 180, 300, 60, EXT)
ollama = p.box("<b>Ollama (GPU)</b><br>qwen3.5:4b drafting locally,<br>qwen3-embedding:0.6b everywhere", 880, 270, 300, 70, EXT)
mail = p.box("<b>Resend / SMTP</b><br>magic links, invites, answers ready,<br>payment failed", 880, 370, 300, 70, EXT)
ph = p.box("<b>PostHog</b><br>product events (optional)", 880, 470, 300, 60, EXT)
p.arrow(owner, app, "sign up, upload policies, invite, pay")
p.arrow(rev, app, "review, edit, approve, export")
p.arrow(staff, app, "MRR, funnel, orgs")
p.arrow(app, stripe, "HTTPS + idempotency keys", both=True)
p.arrow(app, claude, "structured output")
p.arrow(app, ollama, "OpenAI-compatible /v1")
p.arrow(app, mail, "once per key")
p.arrow(app, ph, "events", dashed=True)
p.legend(1220, 520)
pages.append(p)

# ---------- 2. Containers ----------
p = Page("cnt", "2 Containers", 1500, 860)
p.title("Containers (C4 level 2)", "One Postgres holds app data, vectors, the job queue and the webhook inbox")
user = p.person("Browser", 50, 360)
web = p.box("<b>Web</b> (Next.js 16, App Router)<br>pages, server actions, /api/auth,<br>/api/stripe/webhook, CSV export", 260, 330, 300, 110, OURS)
proxy = p.box("<b>proxy.ts</b><br>redirect signed-out users<br>(auth is checked again in every action)", 260, 170, 300, 70, OURS)
worker = p.box("<b>Worker</b> (pg-boss)<br>ingest, answer, sync seats,<br>report overage (cron), dead letters", 260, 560, 300, 110, OURS)
pg = p.db("<b>Postgres 17 + pgvector</b><br>auth, orgs, billing mirror,<br>documents, chunks (HNSW + GIN),<br>questions, usage ledger, events", 700, 420, 250, 150)
q = p.queue("pgboss schema<br>4 queues + dead-letter", 700, 640, 200, 56)
inbox = p.queue("stripe_events inbox", 700, 330, 200, 48)
sim = p.box("<b>Stripe</b> (or local Billing simulator)", 1080, 220, 300, 60, EXT)
llm = p.box("<b>Claude / Ollama</b>", 1080, 560, 300, 50, EXT)
emb = p.box("<b>Embeddings</b> qwen3-embedding:0.6b", 1080, 460, 300, 50, EXT)
mailx = p.box("<b>Resend / Mailpit</b>", 1080, 680, 300, 50, EXT)
p.arrow(user, web, "HTTPS")
p.arrow(user, proxy, "")
p.arrow(web, pg, "Drizzle (pool 10)")
p.arrow(web, inbox, "insert event id")
p.arrow(web, q, "enqueue")
p.arrow(worker, q, "fetch, retry, dead-letter", both=True)
p.arrow(worker, pg, "write answers + usage")
p.arrow(sim, web, "signed webhooks")
p.arrow(web, sim, "Checkout, portal")
p.arrow(worker, sim, "seat quantity, meter events")
p.arrow(worker, llm, "draft")
p.arrow(worker, emb, "embed passages")
p.arrow(web, emb, "embed query", dashed=True)
p.arrow(worker, mailx, "answers ready")
p.legend(1240, 760)
pages.append(p)

# ---------- 3. Deployment ----------
p = Page("dep", "3 Deployment (AWS)", 1500, 860)
p.title("Deployment on AWS", "Terraform in deploy/terraform: ECS Fargate, RDS Postgres 17, ALB, ECR, Secrets Manager")
cloud = p.aws_group("cloud", "AWS Cloud", 40, 90, 1420, 740, "#232F3E")
region = p.aws_group("region", "us-east-1", 70, 130, 1360, 680, "#00A4A6", dashed=True)
vpc = p.aws_group("vpc", "VPC 10.60.0.0/16 (2 AZs)", 100, 170, 1000, 610, AWS_NET)
p.text("Public subnets", 130, 200, 200, 20, 11, True, AWS_NET)
alb = p.aws("application_load_balancer", "ALB :443<br>TLS 1.3 policy", 180, 240, AWS_NET)
nat = p.aws("nat_gateway", "NAT gateway", 420, 240, AWS_NET)
p.text("Private subnets", 130, 360, 200, 20, 11, True, AWS_NET)
web = p.aws("fargate", "web x2<br>Next.js :3000 + embeddings sidecar", 180, 400, AWS_COMPUTE)
wk = p.aws("fargate", "worker 1 to 6 (CPU 60%)<br>+ embeddings sidecar", 460, 400, AWS_COMPUTE)
mig = p.aws("fargate", "migrate (one-off task)", 740, 400, AWS_COMPUTE)
p.text("Database subnets", 130, 560, 200, 20, 11, True, AWS_NET)
rds = p.aws("rds", "RDS Postgres 17 + pgvector<br>Multi-AZ, encrypted, 14-day backups", 460, 610, AWS_DB)
sm = p.aws("secrets_manager", "Secrets Manager<br>ta/prod/app", 1180, 220, AWS_SEC)
ecr = p.aws("ecr", "ECR web + worker<br>immutable tags, scan on push", 1180, 380, AWS_COMPUTE)
cw = p.aws("cloudwatch", "CloudWatch logs (30 d),<br>5xx alarm, Container Insights", 1180, 540, AWS_MGMT)
ext = p.box("Stripe, Claude API, Resend, PostHog", 1150, 690, 250, 50, EXT)
p.arrow(alb, web, "HTTPS to :3000")
p.arrow(web, rds, "5432 TLS", points=[(207, 560), (380, 560), (380, 637)])
p.arrow(wk, rds, "5432 TLS")
p.arrow(mig, rds, "migrations", points=[(767, 637)])
p.arrow(wk, nat, "egress")
p.arrow(nat, ext, "HTTPS")
p.arrow(sm, web, "secrets as env at start", dashed=True, points=[(1207, 340), (330, 340), (330, 427)])
pages.append(p)

# ---------- 4. Data flow ----------
p = Page("df", "4 Data flow", 1500, 760)
p.title("Data flow: policy to approved answer", "Each arrow names what moves; the dashed path is billing")
d1 = p.box("Policy file (.md / .txt)", 40, 140, 190, 50, EXT)
d2 = p.box("documents.content", 290, 140, 180, 50, DATA)
d3 = p.box("chunk by heading<br>max 1,200 chars", 530, 140, 180, 50, OURS)
d4 = p.box("embed 1024-d<br>batches of 32", 770, 140, 180, 50, OURS)
d5 = p.db("chunks<br>tsvector + vector", 1010, 125, 170, 80)
q1 = p.box("Questionnaire CSV / paste", 40, 330, 190, 50, EXT)
q2 = p.box("questions (pending)<br>norm_hash", 290, 330, 180, 50, DATA)
lib = p.box("approved answer with<br>same norm_hash?", 530, 330, 180, 50, OURS)
ret = p.box("hybrid retrieve<br>vector + FTS, RRF, top 6", 770, 330, 180, 50, OURS)
drf = p.box("draft: quotes, answer,<br>confidence, status", 1010, 330, 180, 50, OURS)
chk = p.box("check quotes verbatim,<br>120 words, no em dash", 1010, 450, 180, 50, OURS)
rv = p.box("drafted / needs_review", 770, 450, 180, 50, DATA)
ap = p.box("reviewer approves (version check)", 530, 450, 200, 50, EXT)
ex = p.box("CSV export", 290, 450, 180, 50, EXT)
led = p.queue("usage_ledger (1 row per question)", 1010, 590, 220, 50)
met = p.box("Stripe meter event<br>identifier = ledger id", 1260, 590, 200, 50, EXT)
for a, b, t in [(d1, d2, "upload"), (d2, d3, "text"), (d3, d4, "passages"), (d4, d5, "vectors"), (q1, q2, "rows"), (q2, lib, ""), (ret, drf, "6 passages"), (drf, chk, "JSON"), (chk, rv, ""), (rv, ap, ""), (ap, ex, "approved only")]:
    p.arrow(a, b, t)
p.arrow(lib, ret, "no")
p.arrow(lib, rv, "yes: copy, no charge", points=[(620, 420), (860, 420)])
p.arrow(d5, ret, "same org only", points=[(1095, 270), (860, 270)])
p.arrow(chk, led, "same transaction", dashed=True)
p.arrow(led, met, "overage", dashed=True)
pages.append(p)

# ---------- 5. Sequence ----------
p = Page("seq", "5 Sequence: upgrade and answer", 1600, 980)
p.title("Sequence: upgrade, then draft an answer (with failure paths)", "Red arrows: what happens when a step fails")
cols = [("Owner", EXT), ("Web", OURS), ("Stripe", EXT), ("Postgres", DATA), ("Worker", OURS), ("Model", EXT)]
xs = lifelines(p, cols, gap=250, height=850)
y = 160
for a, b, t, c in [
    (0, 1, "Upgrade to Team", "#212529"),
    (1, 2, "customers.create (idempotency key customer:org)", "#212529"),
    (1, 2, "checkout.sessions.create (seats = members, + metered price)", "#212529"),
    (0, 2, "pays on hosted Checkout", "#212529"),
    (2, 1, "customer.subscription.created (signed)", "#212529"),
    (1, 3, "INSERT stripe_events ON CONFLICT DO NOTHING", "#212529"),
    (1, 2, "subscriptions.retrieve (events can arrive out of order)", "#212529"),
    (1, 3, "UPDATE subscriptions plan=team, seats, period (same tx)", "#212529"),
    (2, 1, "same event again", RED),
    (1, 2, "200 duplicate: inbox row exists, nothing applied", RED),
    (0, 1, "Import questionnaire (20 questions)", "#212529"),
    (1, 3, "INSERT questions + pg-boss jobs (singletonKey = question id)", "#212529"),
    (4, 3, "fetch job, retrieve passages (org filter)", "#212529"),
    (4, 5, "generateText, JSON schema, temperature 0", "#212529"),
    (5, 4, "citations, answer, confidence, status", "#212529"),
    (4, 3, "lock org, check allowance, INSERT usage + UPDATE question (one tx)", "#212529"),
    (5, 4, "timeout / bad JSON", RED),
    (4, 3, "retry x3 with backoff, then dead-letter: question failed", RED),
    (4, 3, "free plan over allowance: question failed, no model call", RED),
]:
    msg(p, xs, a, b, t, y, c)
    y += 40
pages.append(p)

# ---------- 6. Use cases ----------
p = Page("uc", "6 Use cases", 1400, 820)
p.title("Use cases", "Who can do what; roles come from src/lib/permissions.ts")
actors = [("Owner", 60, 120), ("Admin", 60, 280), ("Reviewer", 60, 440), ("Member", 60, 600), ("Platform admin", 1260, 360)]
ids = {n: p.person(n, x, y) for n, x, y in actors}
sysb = p.group("TrustAnswers", 260, 90, 900, 700, OURS, dashed=False)
uc = {}
for i, t in enumerate(["Sign up, create workspace", "Manage plan, seats, invoices", "Invite people, change roles", "Upload / delete policies", "Import questionnaire", "Regenerate an answer", "Edit and approve answers", "Export CSV", "View MRR, funnel, orgs"]):
    col, row = i % 2, i // 2
    uc[t] = p.add(f"ellipse;html=1;whiteSpace=wrap;fillColor={FILL[OURS]};strokeColor={OURS};fontSize=11;", t, 320 + col * 420, 140 + row * 130, 300, 60)
for a, ts in [("Owner", ["Sign up, create workspace", "Manage plan, seats, invoices", "Invite people, change roles"]), ("Admin", ["Invite people, change roles", "Upload / delete policies"]), ("Reviewer", ["Edit and approve answers", "Upload / delete policies", "Export CSV"]), ("Member", ["Import questionnaire", "Regenerate an answer", "Export CSV"]), ("Platform admin", ["View MRR, funnel, orgs"])]:
    for t in ts:
        p.line(ids[a], uc[t])
pages.append(p)

# ---------- 7. Modules ----------
p = Page("mod", "7 Modules", 1500, 860)
p.title("Modules and dependencies (src/)", "Arrows point at what a module uses; UI never touches the database directly")
m = {
    "app": (60, 120, "<b>app/</b><br>pages and layouts (RSC)"),
    "actions": (60, 300, "<b>server/actions.ts</b><br>'use server', returns { error }"),
    "api": (60, 480, "<b>app/api/</b><br>auth, stripe webhook, export"),
    "context": (420, 120, "<b>server/context.ts</b><br>session, org, can(role, permission)"),
    "answers": (420, 300, "<b>server/answers/</b><br>service, draft, prompts v1-v3"),
    "billing": (420, 480, "<b>server/billing/</b><br>plans, service, stripe client"),
    "kb": (780, 300, "<b>server/kb/</b><br>chunk, ingest, retrieve"),
    "ai": (780, 120, "<b>server/ai/</b><br>models (Claude, Ollama, fake)"),
    "jobs": (780, 480, "<b>server/jobs/queue.ts</b><br>pg-boss queues"),
    "auth": (420, 660, "<b>lib/auth.ts</b><br>Better Auth + hooks"),
    "email": (780, 660, "<b>lib/email/</b><br>templates, send once"),
    "db": (1140, 390, "<b>db/</b><br>Drizzle schema, client"),
    "worker": (1140, 120, "<b>worker.ts</b><br>handlers, metrics :9464"),
}
mid = {k: p.box(t, x, y, 260, 64, OURS) for k, (x, y, t) in m.items()}
mid["db"] = mid["db"]
for a, b in [("app", "context"), ("app", "actions"), ("actions", "answers"), ("actions", "billing"), ("actions", "kb"), ("actions", "context"), ("api", "billing"), ("api", "auth"), ("answers", "kb"), ("answers", "billing"), ("answers", "jobs"), ("answers", "email"), ("kb", "ai"), ("answers", "ai"), ("kb", "jobs"), ("billing", "db"), ("kb", "db"), ("answers", "db"), ("auth", "db"), ("auth", "email"), ("auth", "jobs"), ("worker", "answers"), ("worker", "kb"), ("worker", "billing"), ("worker", "jobs")]:
    p.arrow(mid[a], mid[b])
pages.append(p)

# ---------- 8. ERD ----------
p = Page("erd", "8 ERD", 1600, 980)
p.title("Data model (Postgres)", "Every customer table carries org_id; generated from src/db/*.ts")
t = {}
t["org"] = p.table("organization", ["id PK", "name", "slug UNIQUE", "created_at"], 640, 90, INFRA, 220)
t["user"] = p.table("user", ["id PK", "email UNIQUE", "name", "role (platform)", "banned"], 60, 90, INFRA, 220)
t["member"] = p.table("member", ["id PK", "organization_id FK", "user_id FK", "role", "created_at"], 340, 90, INFRA, 230)
t["inv"] = p.table("invitation", ["id PK", "organization_id FK", "email", "role", "status", "expires_at"], 340, 260, INFRA, 230)
t["sub"] = p.table("subscriptions", ["org_id PK FK", "plan enum", "status enum", "seats CHECK >= 1", "stripe_customer_id UNIQUE", "stripe_subscription_id UNIQUE", "seat_item_id", "period_start / end"], 940, 90, DATA, 250)
t["evt"] = p.table("stripe_events", ["event_id PK", "type", "received_at"], 1260, 90, DATA, 220)
t["led"] = p.table("usage_ledger", ["id PK", "org_id FK", "question_id UNIQUE", "period_start", "overage", "reported_at"], 1260, 300, DATA, 220)
t["doc"] = p.table("documents", ["id PK", "org_id FK", "title", "content", "status enum", "chunk_count", "deleted_at"], 640, 330, DATA, 220)
t["chunk"] = p.table("chunks", ["id PK", "document_id FK", "org_id FK", "ord (UNIQUE per doc)", "heading", "content", "tsv GENERATED (GIN)", "embedding vector(1024) (HNSW)"], 640, 560, DATA, 240)
t["qn"] = p.table("questionnaires", ["id PK", "org_id FK", "title", "customer", "status enum", "due_date"], 960, 470, DATA, 230)
t["q"] = p.table("questions", ["id PK", "questionnaire_id FK", "org_id FK", "ord", "text", "norm_hash", "status enum", "answer", "confidence CHECK 0..1", "citations jsonb", "version", "approved_by FK"], 960, 640, DATA, 250)
t["ev"] = p.table("events", ["id PK", "org_id FK", "user_id FK", "name", "props jsonb", "at"], 60, 330, INFRA, 220)
t["aud"] = p.table("audit_log", ["id PK", "org_id FK", "actor_id FK", "action", "entity, entity_id", "at"], 60, 520, INFRA, 220)
t["mail"] = p.table("sent_emails", ["idempotency_key PK", "to", "template", "provider_id"], 60, 720, INFRA, 220)
for a, b, lbl in [("member", "org", "n:1"), ("member", "user", "n:1"), ("inv", "org", "n:1"), ("sub", "org", "1:1"), ("doc", "org", "n:1"), ("chunk", "doc", "n:1"), ("qn", "org", "n:1"), ("q", "qn", "n:1"), ("led", "org", "n:1"), ("ev", "org", "n:1"), ("aud", "org", "n:1")]:
    p.arrow(t[a], t[b], lbl)
pages.append(p)

# ---------- 9. State machines ----------
p = Page("sm", "9 State machines", 1500, 760)
p.title("State machines", "questions.status (top) and subscriptions.status (bottom)")
d0 = p.dot(50, 175)
pe = p.state("pending", 120, 160)
dr = p.state("drafted<br>(confidence >= 0.7, checks pass)", 360, 90, OURS, 200, 56)
nr = p.state("needs_review<br>(failed check / low confidence)", 360, 230, EXT, 200, 56)
ap = p.state("approved", 680, 160, DATA)
fl = p.state("failed<br>(allowance used / dead letter)", 360, 360, RED, 200, 56)
p.arrow(d0, pe, "")
p.arrow(pe, dr, "drafted / library match")
p.arrow(pe, nr, "drafted")
p.arrow(pe, fl, "quota / 4 attempts", RED)
p.arrow(dr, ap, "approve (version)")
p.arrow(nr, ap, "edit + approve")
p.arrow(dr, pe, "regenerate", dashed=True, points=[(300, 70), (195, 70)])
p.arrow(fl, pe, "regenerate", dashed=True, points=[(195, 420)])
s0 = p.dot(50, 575)
sn = p.state("none (free)", 120, 560)
sa = p.state("active", 380, 560, DATA)
spd = p.state("past_due", 640, 470, RED)
sca = p.state("canceled (free again)", 900, 560, INFRA, 180)
p.arrow(s0, sn, "")
p.arrow(sn, sa, "checkout paid")
p.arrow(sa, spd, "invoice.payment_failed", RED)
p.arrow(spd, sa, "invoice paid", points=[(715, 640), (455, 640)])
p.arrow(sa, sca, "deleted / period end after cancel")
p.arrow(spd, sca, "retries exhausted")
p.arrow(sca, sa, "new checkout", dashed=True, points=[(990, 690), (455, 690)])
pages.append(p)

OUT.parent.mkdir(parents=True, exist_ok=True)
OUT.write_text('<mxfile host="generate_diagrams.py">' + "".join(pg.xml() for pg in pages) + "</mxfile>\n", encoding="utf-8")
print(f"{OUT}: {len(pages)} pages")
