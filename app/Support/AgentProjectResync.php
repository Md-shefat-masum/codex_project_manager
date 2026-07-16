<?php

namespace App\Support;

use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\File;
use Illuminate\Support\Facades\Process;

class AgentProjectResync
{
    public function status(string $projectSlug): array
    {
        $state = $this->readState($projectSlug);
        $runningTask = $this->runningTask($projectSlug);
        $pendingTasks = $this->pendingTasks($projectSlug);

        return [
            ...$state,
            'running_task' => $runningTask,
            'pending_tasks' => count($pendingTasks),
            'next_check_in_seconds' => $state['enabled']
                ? max(0, now()->diffInSeconds(Carbon::parse($state['next_check_at']), false))
                : null,
        ];
    }

    public function toggle(string $projectSlug, bool $enabled, int $intervalSeconds = 120): array
    {
        $state = $this->readState($projectSlug);
        $state['enabled'] = $enabled;
        $state['interval_seconds'] = max(60, $intervalSeconds);
        $state['status'] = $enabled ? 'waiting' : 'paused';
        $state['message'] = $enabled
            ? 'Resync scheduler is waiting for the next check.'
            : 'Resync scheduler is paused for this project.';
        $state['next_check_at'] = $enabled
            ? now()->addSeconds($state['interval_seconds'])->toIso8601String()
            : null;

        $this->writeState($projectSlug, $state);

        return $this->status($projectSlug);
    }

    public function runDueProjects(): array
    {
        $root = base_path('agent_projects');
        File::ensureDirectoryExists($root, 0755, true);

        return collect(File::directories($root))
            ->map(fn (string $directory) => $this->runIfDue(basename($directory)))
            ->filter()
            ->values()
            ->all();
    }

    public function runIfDue(string $projectSlug): ?array
    {
        $state = $this->readState($projectSlug);
        if (! $state['enabled']) {
            return null;
        }

        if (Carbon::parse($state['next_check_at'])->isFuture()) {
            return null;
        }

        return $this->check($projectSlug);
    }

    public function check(string $projectSlug, bool $force = false): array
    {
        $state = $this->readState($projectSlug);
        if (! $state['enabled'] && ! $force) {
            return $this->status($projectSlug);
        }

        $state = [
            ...$state,
            'status' => 'checking',
            'message' => 'Checking project tasks and Git state.',
            'last_check_at' => now()->toIso8601String(),
        ];
        $this->writeState($projectSlug, $state);

        $runningTask = $this->runningTask($projectSlug);
        if ($runningTask) {
            return $this->finishCheck($projectSlug, [
                ...$state,
                'status' => 'running',
                'message' => "Task already running: {$runningTask['title']}. No restart needed.",
            ]);
        }

        $pendingTasks = $this->pendingTasks($projectSlug);
        if (count($pendingTasks) === 0) {
            $gitSummary = $this->syncGit($projectSlug);

            return $this->finishCheck($projectSlug, [
                ...$state,
                'status' => $gitSummary['ok'] ? 'idle' : 'needs_attention',
                'message' => $gitSummary['message'] ?: 'No queued task found.',
                'last_git_status' => $gitSummary,
            ]);
        }

        $gitSummary = $this->syncGit($projectSlug);
        if (! $gitSummary['ok']) {
            return $this->finishCheck($projectSlug, [
                ...$state,
                'status' => 'needs_attention',
                'message' => $gitSummary['message'],
                'last_git_status' => $gitSummary,
            ]);
        }

        $startSummary = $this->startTask($projectSlug, $pendingTasks[0]);

        return $this->finishCheck($projectSlug, [
            ...$state,
            'status' => $startSummary['ok'] ? 'started_task' : 'needs_attention',
            'message' => $startSummary['message'],
            'last_git_status' => $gitSummary,
            'last_started_task' => $startSummary['task'] ?? null,
        ]);
    }

    private function finishCheck(string $projectSlug, array $state): array
    {
        $state['next_check_at'] = now()
            ->addSeconds($state['interval_seconds'] ?? 120)
            ->toIso8601String();

        $this->writeState($projectSlug, $state);

        return $this->status($projectSlug);
    }

    private function startTask(string $projectSlug, array $task): array
    {
        $projectRoot = $this->projectDirectory($projectSlug);
        $runDirectory = "{$projectRoot}/.agent/runs";
        $taskPath = $task['path'];
        $taskId = pathinfo($taskPath, PATHINFO_FILENAME);
        $logPath = "{$runDirectory}/{$taskId}.log";
        $scriptPath = "{$runDirectory}/{$taskId}.sh";
        $metaPath = "{$runDirectory}/{$taskId}.json";
        $metadata = $this->metadata($projectSlug);
        $projectUid = $metadata['project_uid'] ?? "prj-{$projectSlug}";
        $conversationPath = "{$projectRoot}/.agent/tasks/{$taskId}.conversation.json";
        $taskMeta = File::exists($conversationPath)
            ? (json_decode(File::get($conversationPath), true) ?: [])
            : [];
        $model = $taskMeta['model'] ?? 'gpt-5.5';
        $reasoning = in_array($taskMeta['reasoning'] ?? null, ['low', 'medium', 'high', 'xhigh', 'max', 'ultra'], true)
            ? $taskMeta['reasoning']
            : 'medium';
        $privateKeyPath = storage_path("app/codex-project-keys/{$projectUid}/deploy_key");
        $sshCommand = File::exists($privateKeyPath)
            ? 'ssh -i '.escapeshellarg($privateKeyPath).' -o IdentitiesOnly=yes -o StrictHostKeyChecking=accept-new'
            : null;
        $path = $this->processPath();

        File::ensureDirectoryExists($runDirectory, 0755, true);

        $codexCheck = Process::timeout(5)
            ->env(['PATH' => $path])
            ->run(['bash', '-lc', 'command -v codex']);

        if (! $codexCheck->successful()) {
            return [
                'ok' => false,
                'message' => 'Codex CLI was not found on the backend PATH.',
            ];
        }

        $runnerCommand = 'cat '.escapeshellarg($taskPath)
            .' | codex exec --cd '.escapeshellarg($projectRoot)
            .' --model '.escapeshellarg($model)
            .' --config '.escapeshellarg('model_reasoning_effort="'.$reasoning.'"')
            .' --dangerously-bypass-approvals-and-sandbox -';

        $script = implode("\n", [
            '#!/usr/bin/env bash',
            'set -o pipefail',
            'export PATH='.escapeshellarg($path),
            'cd '.escapeshellarg($projectRoot),
            'exec >> '.escapeshellarg($logPath).' 2>&1',
            'echo "=== Scheduled Codex task run started at $(date) ==="',
            'echo "Project: '.addslashes($projectSlug).'"',
            'echo "Task: '.addslashes($task['title']).'"',
            'echo "Model: '.addslashes($model).'"',
            'echo "Reasoning: '.addslashes($reasoning).'"',
            $sshCommand ? 'export GIT_SSH_COMMAND='.escapeshellarg($sshCommand) : 'true',
            $sshCommand ? 'git config core.sshCommand '.escapeshellarg($sshCommand) : 'true',
            $runnerCommand,
            'status=$?',
            'echo "=== Codex task run finished with status ${status} at $(date) ==="',
            'exit ${status}',
            '',
        ]);

        File::put($scriptPath, $script);
        chmod($scriptPath, 0755);
        File::put($logPath, "Queued scheduled Codex runner for {$task['title']}\n");

        $start = Process::timeout(8)
            ->env(['PATH' => $path])
            ->run(['bash', '-lc', 'nohup '.escapeshellarg($scriptPath).' >/dev/null 2>&1 & echo $!']);

        if (! $start->successful()) {
            return [
                'ok' => false,
                'message' => trim($start->errorOutput() ?: $start->output()) ?: 'Unable to start scheduled task runner.',
            ];
        }

        File::put($metaPath, json_encode([
            'project_uid' => $projectUid,
            'project_slug' => $projectSlug,
            'task_id' => $taskId,
            'title' => $task['title'],
            'model' => $model,
            'reasoning' => $reasoning,
            'status' => 'Running',
            'started_by' => 'scheduler',
            'pid' => trim($start->output()),
            'tmux_session' => "codex-{$projectSlug}",
            'task_path' => $taskPath,
            'log_path' => $logPath,
            'script_path' => $scriptPath,
            'runner_command' => $runnerCommand,
            'started_at' => now()->toIso8601String(),
        ], JSON_PRETTY_PRINT | JSON_UNESCAPED_SLASHES));

        return [
            'ok' => true,
            'message' => "Started queued task: {$task['title']}.",
            'task' => [
                'id' => $taskId,
                'title' => $task['title'],
                'log_path' => $logPath,
            ],
        ];
    }

    private function syncGit(string $projectSlug): array
    {
        $projectRoot = $this->projectDirectory($projectSlug);
        if (! File::isDirectory("{$projectRoot}/.git")) {
            return ['ok' => true, 'message' => 'Local project has no Git repository yet.'];
        }

        $metadata = $this->metadata($projectSlug);
        $projectUid = $metadata['project_uid'] ?? "prj-{$projectSlug}";
        $privateKeyPath = storage_path("app/codex-project-keys/{$projectUid}/deploy_key");
        $sshCommand = File::exists($privateKeyPath)
            ? 'ssh -i '.escapeshellarg($privateKeyPath).' -o IdentitiesOnly=yes -o StrictHostKeyChecking=accept-new'
            : null;
        $env = ['PATH' => $this->processPath()];
        if ($sshCommand) {
            $env['GIT_SSH_COMMAND'] = $sshCommand;
        }
        $run = fn (string $command) => Process::timeout(120)
            ->path($projectRoot)
            ->env($env)
            ->run(['bash', '-lc', $command]);

        if ($sshCommand) {
            $run('git config core.sshCommand '.escapeshellarg($sshCommand));
        }

        $branch = trim($run('git branch --show-current')->output()) ?: ($metadata['agent_branch'] ?? 'main');
        $fetch = $run('git fetch origin');
        if (! $fetch->successful()) {
            return [
                'ok' => false,
                'message' => trim($fetch->errorOutput() ?: $fetch->output()) ?: 'Unable to fetch origin.',
            ];
        }

        $remoteExists = $run('git rev-parse --verify --quiet '.escapeshellarg("origin/{$branch}"));
        if (! $remoteExists->successful()) {
            $push = $run('git push -u origin '.escapeshellarg($branch));

            return [
                'ok' => $push->successful(),
                'message' => $push->successful()
                    ? "Remote branch origin/{$branch} created."
                    : (trim($push->errorOutput() ?: $push->output()) ?: 'Unable to push new remote branch.'),
            ];
        }

        $counts = trim($run('git rev-list --left-right --count '.escapeshellarg("origin/{$branch}...HEAD"))->output());
        [$behind, $ahead] = array_pad(array_map('intval', preg_split('/\s+/', $counts)), 2, 0);

        if ($behind > 0) {
            $pull = $run('git pull --rebase origin '.escapeshellarg($branch));
            if (! $pull->successful()) {
                return [
                    'ok' => false,
                    'message' => trim($pull->errorOutput() ?: $pull->output()) ?: 'Unable to pull remote changes.',
                ];
            }
        }

        if ($ahead > 0) {
            $push = $run('git push -u origin '.escapeshellarg($branch));
            if (! $push->successful()) {
                return [
                    'ok' => false,
                    'message' => trim($push->errorOutput() ?: $push->output()) ?: 'Unable to push local commits.',
                ];
            }
        }

        return [
            'ok' => true,
            'message' => $ahead > 0 || $behind > 0
                ? "Git synced. Local ahead {$ahead}, remote ahead {$behind}."
                : 'Git already synced with origin.',
            'ahead' => $ahead,
            'behind' => $behind,
            'branch' => $branch,
        ];
    }

    private function runningTask(string $projectSlug): ?array
    {
        $runDirectory = $this->projectDirectory($projectSlug).'/.agent/runs';
        if (! File::isDirectory($runDirectory)) {
            return null;
        }

        foreach (File::files($runDirectory) as $file) {
            if (! str_ends_with($file->getFilename(), '.json')) {
                continue;
            }

            $meta = json_decode(File::get($file->getPathname()), true) ?: [];
            $logPath = $meta['log_path'] ?? null;
            $log = $logPath && File::exists($logPath) ? File::get($logPath) : '';
            if (($meta['status'] ?? null) === 'Running' && ! preg_match('/finished with status\s+\d+/', $log)) {
                return [
                    'id' => $meta['task_id'] ?? $file->getFilenameWithoutExtension(),
                    'title' => $meta['title'] ?? 'Running task',
                    'log_path' => $logPath,
                ];
            }
        }

        return null;
    }

    private function pendingTasks(string $projectSlug): array
    {
        $taskDirectory = $this->projectDirectory($projectSlug).'/.agent/tasks';
        if (! File::isDirectory($taskDirectory)) {
            return [];
        }

        return collect(File::files($taskDirectory))
            ->filter(fn ($file) => str_ends_with($file->getFilename(), '.md'))
            ->filter(function ($file) use ($projectSlug) {
                $taskId = $file->getFilenameWithoutExtension();
                $metaPath = $this->projectDirectory($projectSlug)."/.agent/runs/{$taskId}.json";
                if (! File::exists($metaPath)) {
                    return true;
                }

                $meta = json_decode(File::get($metaPath), true) ?: [];
                return in_array($meta['status'] ?? 'Queued', ['Queued'], true);
            })
            ->sortBy(fn ($file) => $file->getMTime())
            ->values()
            ->map(function ($file) {
                $markdown = File::get($file->getPathname());
                preg_match('/^#\s+(.+)$/m', $markdown, $titleMatch);

                return [
                    'path' => $file->getPathname(),
                    'title' => trim($titleMatch[1] ?? $file->getFilenameWithoutExtension()),
                ];
            })
            ->all();
    }

    private function readState(string $projectSlug): array
    {
        $path = $this->statePath($projectSlug);
        $state = File::exists($path)
            ? (json_decode(File::get($path), true) ?: [])
            : [];

        return [
            'enabled' => $state['enabled'] ?? true,
            'interval_seconds' => $state['interval_seconds'] ?? 120,
            'status' => $state['status'] ?? 'waiting',
            'message' => $state['message'] ?? 'Resync scheduler is waiting for the next check.',
            'last_check_at' => $state['last_check_at'] ?? null,
            'next_check_at' => $state['next_check_at'] ?? now()->addSeconds(120)->toIso8601String(),
            'last_git_status' => $state['last_git_status'] ?? null,
            'last_started_task' => $state['last_started_task'] ?? null,
        ];
    }

    private function writeState(string $projectSlug, array $state): void
    {
        File::ensureDirectoryExists(dirname($this->statePath($projectSlug)), 0755, true);
        File::put($this->statePath($projectSlug), json_encode($state, JSON_PRETTY_PRINT | JSON_UNESCAPED_SLASHES));
    }

    private function metadata(string $projectSlug): array
    {
        $path = $this->projectDirectory($projectSlug).'/.agent/project.json';

        return File::exists($path)
            ? (json_decode(File::get($path), true) ?: [])
            : [];
    }

    private function statePath(string $projectSlug): string
    {
        return $this->projectDirectory($projectSlug).'/.agent/resync.json';
    }

    private function projectDirectory(string $projectSlug): string
    {
        return base_path("agent_projects/{$projectSlug}");
    }

    private function processPath(): string
    {
        return implode(':', array_filter([
            env('CODEX_CLI_BIN_DIR'),
            '/Users/itm4/.homebrew/bin',
            '/opt/homebrew/bin',
            '/usr/local/bin',
            getenv('PATH'),
        ]));
    }
}
