#!/usr/bin/env node
const { execFileSync } = require("node:child_process")
const { repository, ...permissions } = require("./template.json")

const repos = process.argv.slice(2)
if (!repos.length) {
	const args = ["repo", "view", "--json", "nameWithOwner", "--jq", ".nameWithOwner"]
	repos.push(execFileSync("gh", args, { encoding: "utf8" }).trim())
}

for (const repo of repos) {
	if (!/^[\w-]+\/(?!\.{1,2}$)[\w.-]+$/.test(repo)) throw new Error(`Expected owner/repository, got ${repo}`)
	const path = `repos/${repo}`
	const current = JSON.parse(execFileSync("gh", ["api", path]))
	if (current.archived) {
		console.log(`${repo}: archived, skipped`)
		continue
	}

	if (Object.entries(repository).some(([key, value]) => current[key] !== value)) {
		execFileSync("gh", ["api", path, "--method", "PATCH", "--input", "-"], { input: JSON.stringify(repository) })
	}

	if (current.security_and_analysis?.dependabot_security_updates?.status !== "enabled") {
		execFileSync("gh", ["api", `${path}/vulnerability-alerts`, "--method", "PUT"])
		execFileSync("gh", ["api", `${path}/automated-security-fixes`, "--method", "PUT"])
	}
	if (current.visibility === "public") {
		const args = ["api", `${path}/private-vulnerability-reporting`]
		if (!JSON.parse(execFileSync("gh", args)).enabled) execFileSync("gh", [...args, "--method", "PUT"])
	}

	for (const [endpoint, settings] of Object.entries(permissions)) {
		if (endpoint.endsWith("/fork-pr-contributor-approval") && current.visibility !== "public") continue
		const args = ["api", `${path}/${endpoint}`]
		const active = JSON.parse(execFileSync("gh", args))
		if (Object.entries(settings).every(([key, value]) => active[key] === value)) continue
		args.push("--method", "PUT", "--input", "-")
		try {
			execFileSync("gh", args, { input: JSON.stringify(settings) })
		} catch (error) {
			if (!settings.can_approve_pull_request_reviews || !/HTTP (403|409|422)/.test(error.stderr)) throw error
			const { default_workflow_permissions } = settings
			if (active.default_workflow_permissions !== default_workflow_permissions) {
				execFileSync("gh", args, { input: JSON.stringify({ default_workflow_permissions }) })
			}
			console.warn(`${repo}: cannot enable Actions pull requests, keeping the current policy`)
		}
	}
	console.log(`${repo}: synced`)
}
