import Cover from "./slides/00-cover.astro";
import Title from "./slides/01-title.astro";
import Architecture from "./slides/02-architecture.astro";
import Pipeline from "./slides/03-pipeline.astro";
import SiteToCloud from "./slides/03-site-to-cloud.astro";
import Authentication from "./slides/04-authentication.astro";
import Infrastructure from "./slides/05-infrastructure.astro";
import Environments from "./slides/06-environments.astro";
import Observability from "./slides/07-observability.astro";
import Incident from "./slides/08-incident.astro";
import Demo from "./slides/09-demo.astro";
import Reflections from "./slides/10-reflections.astro";

export const slides = [
	{ title: "Platforms Week 4 Checkpoint", component: Cover },
	{ title: "From commit to cloud", component: Title },
	{ title: "High-Level Design", component: Architecture },
	{
		title: "How the Site, GitHub, GitHub Actions & Azure Work Together",
		component: SiteToCloud,
	},
	{ title: "A traceable path to deployment", component: Pipeline },
	{ title: "Identity instead of stored passwords", component: Authentication },
	{ title: "Infrastructure described in code", component: Infrastructure },
	{ title: "Separate state, shared design", component: Environments },
	{
		title: "Logs are a start, not an alerting strategy",
		component: Observability,
	},
	{ title: "An incident needs evidence", component: Incident },
	{ title: "Show the application, then the delivery", component: Demo },
	{ title: "What we would change next", component: Reflections },
];
