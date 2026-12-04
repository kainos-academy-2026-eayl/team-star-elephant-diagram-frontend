import Cover from "./slides/00-cover.astro";
import SiteOverviewDemo from "./slides/01-site-overview-demo.astro";
import Goal from "./slides/02-goal.astro";
import SiteToCloud from "./slides/03-site-to-cloud.astro";
import InfrastructureAsCode from "./slides/04-infrastructure-as-code.astro";
import Architecture from "./slides/05-architecture.astro";
import Pipeline from "./slides/06-pipeline.astro";
import Identity from "./slides/07-identity.astro";
import PipelineDemo from "./slides/08-pipeline-demo.astro";
import Observability from "./slides/09-observability.astro";
import Workbooks from "./slides/10-workbooks.astro";
import EmailAlerts from "./slides/11-email-alerts.astro";
import WafReview from "./slides/12-waf-review.astro";
import Reflections from "./slides/13-reflections.astro";
import AiAssistance from "./slides/14-ai-assistance.astro";
import KeyTakeaways from "./slides/15-key-takeaways.astro";
import ThankYou from "./slides/16-thank-you.astro";

export const slides = [
	{ title: "Introduction", component: Cover, presenter: "Rose" },
	{
		title: "Demo: Site overview (running on prod)",
		component: SiteOverviewDemo,
		presenter: "Dáire",
	},
	{ title: "What's the goal?", component: Goal, presenter: "Adam" },
	{
		title: "How the Site, GitHub, GitHub Actions & Azure Work Together",
		component: SiteToCloud,
		presenter: "Dáire",
	},
	{
		title: "Infrastructure as code",
		component: InfrastructureAsCode,
		presenter: "Rose",
	},
	{ title: "High-Level Design", component: Architecture, presenter: "Karen" },
	{
		title: "A traceable path to deployment",
		component: Pipeline,
		presenter: "Rose & Adam",
	},
	{
		title: "Identity instead of stored passwords",
		component: Identity,
		presenter: "Rose",
	},
	{ title: "Demo: Pipeline video", component: PipelineDemo, presenter: "Adam" },
	{
		title: "Observability overview",
		component: Observability,
		presenter: "Karen",
	},
	{ title: "Workbooks", component: Workbooks, presenter: "Karen" },
	{ title: "Email alerts", component: EmailAlerts, presenter: "Karen" },
	{
		title: "Well-Architected Framework review",
		component: WafReview,
		presenter: "Adam",
	},
	{
		title: "What we learned & would change",
		component: Reflections,
		presenter: "Karen",
	},
	{ title: "AI & testing", component: AiAssistance, presenter: "Dáire" },
	{ title: "3 key takeaways", component: KeyTakeaways, presenter: "Dáire" },
	{ title: "Thank you", component: ThankYou, presenter: "Dáire" },
];
