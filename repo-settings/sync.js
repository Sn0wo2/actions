#!/usr/bin/env bun
import { $ } from "bun"

const token = process.env.GH_TOKEN ?? process.env.GITHUB_TOKEN ?? (await $`gh auth token`.text()).trim()

const api = async (method, path, body) => {
	const res = await fetch(`https://api.github.com/${path}`, {
		method,
		headers: { authorization: `Bearer ${token}`, accept: "application/vnd.github+json" },
		body: body && JSON.stringify(body),
	})
	const text = await res.text()
	if (!res.ok) throw new Error(`${method} ${path}: ${res.status} ${text}`)
	return text ? JSON.parse(text) : undefined
}

const repos = Bun.argv.length > 2 ? Bun.argv.slice(2) : [(await $`gh repo view --json nameWithOwner -q .nameWithOwner`.text()).trim()]

for (const repo of repos) {
	const { archived, visibility } = await api("GET", `repos/${repo}`)
	if (archived) {
		console.log(`${repo}: archived, skipped`)
		continue
	}
	await api("PATCH", `repos/${repo}`, {
		has_projects: false,
		has_downloads: false,
		has_discussions: true,
		allow_auto_merge: true,
		delete_branch_on_merge: true,
		allow_update_branch: true,
		web_commit_signoff_required: true,
	})
	await api("PUT", `repos/${repo}/vulnerability-alerts`)
	await api("PUT", `repos/${repo}/automated-security-fixes`)
	await api("PUT", `repos/${repo}/actions/permissions/artifact-and-log-retention`, { days: 7 })
	await api("PUT", `repos/${repo}/actions/permissions/workflow`, {
		default_workflow_permissions: "read",
	})
	if (visibility === "public") {
		await api("PUT", `repos/${repo}/private-vulnerability-reporting`)
		await api("PUT", `repos/${repo}/actions/permissions/fork-pr-contributor-approval`, {
			approval_policy: "first_time_contributors",
		})
	}
	console.log(`${repo}: synced`)
}
