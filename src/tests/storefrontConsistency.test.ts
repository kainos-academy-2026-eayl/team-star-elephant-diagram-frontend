import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const PAGES_DIR = "src/pages";
const allPages = readdirSync(PAGES_DIR)
	.filter((name) => name.endsWith(".njk"))
	.sort();

const adminPages = allPages.filter((name) => name.startsWith("admin"));
const storefrontPages = allPages.filter((name) => !name.startsWith("admin"));

describe("site-wide layout and CSS consistency", () => {
	it.each(storefrontPages)(
		"storefront page %s uses the shared Sedshed site header, menu and site.css",
		(page) => {
			const source = readFileSync(join(PAGES_DIR, page), "utf8");
			expect(source).toContain('<body class="site">');
			expect(source).toContain('href="/site.css"');
			expect(source).toContain("partials/site-header.njk");
			expect(source).toContain("partials/site-menu.njk");
			expect(source).not.toContain('class="navbar"');
			expect(source).not.toContain("Category 1");
			expect(source).not.toContain('href="styles.css"');
		},
	);

	it.each(adminPages)(
		"admin page %s uses the shared admin layout and admin.css",
		(page) => {
			const source = readFileSync(join(PAGES_DIR, page), "utf8");
			expect(source).toContain('<body class="admin">');
			expect(source).toContain('href="/admin.css"');
			expect(source).toContain("partials/admin-nav.njk");
		},
	);
});
