<?php

use App\Support\AgentProjectResync;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Facades\File;
use Illuminate\Support\Facades\Process;
use Illuminate\Support\Facades\Route;
use Illuminate\Support\Str;

Route::post('/api/login', function (Request $request) {
    $credentials = $request->validate([
        'email' => ['required', 'email'],
        'password' => ['required', 'string'],
    ]);

    if (! Auth::attempt($credentials)) {
        return response()->json([
            'message' => 'Invalid email or password.',
        ], 422);
    }

    $request->session()->regenerate();

    return response()->json([
        'user' => $request->user()->only(['id', 'name', 'email']),
    ]);
});

Route::post('/api/logout', function (Request $request) {
    Auth::logout();

    $request->session()->invalidate();
    $request->session()->regenerateToken();

    return response()->json(['message' => 'Logged out.']);
});

Route::get('/api/me', function (Request $request) {
    return response()->json([
        'user' => $request->user()?->only(['id', 'name', 'email']),
    ]);
});

if (! function_exists('agent_task_title_from_markdown')) {
    function agent_task_title_from_markdown(string $path): string
    {
        $file = new SplFileObject($path);
        $lineCount = 0;

        while (! $file->eof() && $lineCount < 40) {
            $line = trim((string) $file->fgets());
            if (preg_match('/^#\s+(.+)$/', $line, $match)) {
                return trim($match[1]);
            }
            $lineCount++;
        }

        return pathinfo($path, PATHINFO_FILENAME);
    }
}

if (! function_exists('agent_file_tail')) {
    function agent_file_tail(string $path, int $bytes = 65536): string
    {
        if (! File::exists($path)) {
            return '';
        }

        $size = File::size($path);
        $handle = fopen($path, 'rb');
        if (! $handle) {
            return '';
        }

        fseek($handle, max(0, $size - $bytes));
        $contents = stream_get_contents($handle) ?: '';
        fclose($handle);

        return $contents;
    }
}

if (! function_exists('agent_task_state')) {
    function agent_task_state(string $taskPath, bool $detailed = false): array
    {
        $taskId = pathinfo($taskPath, PATHINFO_FILENAME);
        $runMetaPath = dirname($taskPath, 2)."/runs/{$taskId}.json";
        $runMeta = File::exists($runMetaPath)
            ? (json_decode(File::get($runMetaPath), true) ?: [])
            : [];
        $runStatus = $runMeta['status'] ?? 'Queued';
        $exitCode = null;
        $logExcerpt = null;
        $logPath = $runMeta['log_path'] ?? dirname($taskPath, 2)."/runs/{$taskId}.log";
        $runLog = File::exists($logPath) ? agent_file_tail($logPath) : '';

        if ($runLog !== '') {
            $hasBlocker = str_contains($runLog, 'Operation not permitted')
                || str_contains($runLog, 'Could not resolve hostname')
                || str_contains($runLog, 'Could not read from remote repository')
                || str_contains($runLog, 'denied to deploy key')
                || str_contains($runLog, 'Push did not complete')
                || str_contains($runLog, 'not committed or pushed')
                || str_contains($runLog, 'Current status: files created locally');

            if (preg_match('/finished with status\s+(\d+)/', $runLog, $statusMatch)) {
                $exitCode = (int) $statusMatch[1];
                $runStatus = $exitCode === 0 ? 'Completed' : ($hasBlocker ? 'Needs Approval' : 'Failed');
            } elseif ($hasBlocker) {
                $runStatus = 'Needs Approval';
            }

            if (File::exists($runMetaPath) && (($runMeta['status'] ?? null) !== $runStatus || ($runMeta['exit_code'] ?? null) !== $exitCode)) {
                File::put($runMetaPath, json_encode([
                    ...$runMeta,
                    'status' => $runStatus,
                    'exit_code' => $exitCode,
                    'finished_at' => $exitCode !== null ? now()->toIso8601String() : ($runMeta['finished_at'] ?? null),
                ], JSON_PRETTY_PRINT | JSON_UNESCAPED_SLASHES));
            }

            if ($detailed) {
                $logExcerpt = collect(explode("\n", $runLog))
                    ->map(fn ($line) => trim($line))
                    ->filter()
                    ->take(-16)
                    ->implode("\n");
            }
        }

        return [
            'runMeta' => $runMeta,
            'status' => $runStatus,
            'exitCode' => $exitCode,
            'logPath' => File::exists($logPath) ? $logPath : ($runMeta['log_path'] ?? null),
            'logExcerpt' => $logExcerpt,
        ];
    }
}

if (! function_exists('agent_build_task_payload')) {
    function agent_build_task_payload(string $path, int $sequence, bool $detailed = false): array
    {
        $taskId = pathinfo($path, PATHINFO_FILENAME);
        $state = agent_task_state($path, $detailed);
        $runMeta = $state['runMeta'];
        $conversationPath = dirname($path)."/{$taskId}.conversation.json";
        $taskMeta = File::exists($conversationPath)
            ? (json_decode(File::get($conversationPath), true) ?: [])
            : [];
        $title = $taskMeta['title'] ?? agent_task_title_from_markdown($path);
        $payload = [
            'id' => $taskId,
            'sequence' => (int) ($taskMeta['sequence'] ?? $sequence),
            'title' => $title,
            'status' => $state['status'],
            'priority' => $sequence === 1 ? 'High' : 'Medium',
            'agent' => 'Codex Agent 01',
            'createdAt' => date('M j, Y g:i A', File::lastModified($path)),
            'model' => $runMeta['model'] ?? $taskMeta['model'] ?? 'gpt-5.5',
            'reasoning' => $runMeta['reasoning'] ?? $taskMeta['reasoning'] ?? 'medium',
            'hasMarkdownPlan' => true,
            'hasLog' => $state['logPath'] !== null,
            'detailLoaded' => $detailed,
            'startedBy' => $runMeta['started_by'] ?? null,
            'startedAt' => $runMeta['started_at'] ?? null,
        ];

        if (! $detailed) {
            return $payload;
        }

        $markdown = File::get($path);
        $summary = str($markdown)
            ->replaceMatches('/[#*_`>-]/', '')
            ->squish()
            ->limit(160)
            ->value();

        return [
            ...$payload,
            'summary' => $summary ?: 'Markdown task plan saved for this project.',
            'markdownPlan' => $markdown,
            'taskPath' => $path,
            'logPath' => $state['logPath'],
            'exitCode' => $state['exitCode'],
            'logExcerpt' => $state['logExcerpt'],
            'runnerCommand' => $runMeta['runner_command'] ?? null,
        ];
    }
}

if (! function_exists('agent_task_sequence_from_file')) {
    function agent_task_sequence_from_file(string $path): int
    {
        $taskId = pathinfo($path, PATHINFO_FILENAME);
        if (preg_match('/^(\d{1,6})(?:-|_)/', $taskId, $match)) {
            return (int) $match[1];
        }

        $conversationPath = dirname($path)."/{$taskId}.conversation.json";
        if (File::exists($conversationPath)) {
            $meta = json_decode(File::get($conversationPath), true) ?: [];
            return (int) ($meta['sequence'] ?? 0);
        }

        return 0;
    }
}

if (! function_exists('agent_next_task_sequence')) {
    function agent_next_task_sequence(string $taskDirectory): int
    {
        if (! File::isDirectory($taskDirectory)) {
            return 1;
        }

        $taskFiles = collect(File::files($taskDirectory))
            ->filter(fn ($file) => str_ends_with($file->getFilename(), '.md'))
            ->values();
        $maxSequence = $taskFiles
            ->map(fn ($file) => agent_task_sequence_from_file($file->getPathname()))
            ->max() ?: 0;

        if ($maxSequence < 1) {
            return $taskFiles->count() + 1;
        }

        return $maxSequence + 1;
    }
}

if (! function_exists('agent_task_file_records')) {
    function agent_task_file_records(string $taskDirectory): array
    {
        if (! File::isDirectory($taskDirectory)) {
            return [];
        }

        return collect(File::files($taskDirectory))
            ->filter(fn ($file) => str_ends_with($file->getFilename(), '.md'))
            ->sortBy(fn ($file) => $file->getMTime())
            ->values()
            ->map(fn ($file, $index) => [
                'path' => $file->getPathname(),
                'mtime' => $file->getMTime(),
                'sequence' => agent_task_sequence_from_file($file->getPathname()) ?: $index + 1,
            ])
            ->sortByDesc('mtime')
            ->values()
            ->all();
    }
}

if (! function_exists('agent_serial_task_id')) {
    function agent_serial_task_id(string $title, int $sequence, string $taskDirectory): string
    {
        $slug = str($title)
            ->lower()
            ->replaceMatches('/[^a-z0-9]+/', '-')
            ->trim('-')
            ->limit(56, '')
            ->trim('-')
            ->value() ?: 'task';
        $base = sprintf('%03d-%s', $sequence, $slug);
        $taskId = $base;
        $suffix = 2;

        while (File::exists("{$taskDirectory}/{$taskId}.md")) {
            $taskId = "{$base}-{$suffix}";
            $suffix++;
        }

        return $taskId;
    }
}

if (! function_exists('agent_project_directory')) {
    function agent_project_directory(string $projectUid, string $projectSlug): string
    {
        $slug = str($projectSlug)
            ->lower()
            ->replaceMatches('/[^a-z0-9-]+/', '-')
            ->trim('-')
            ->value();
        $directory = base_path("agent_projects/{$slug}");

        abort_unless($slug !== '' && File::isDirectory($directory), 404, 'Project directory not found.');

        $metadataPath = "{$directory}/.agent/project.json";
        if (File::exists($metadataPath)) {
            $metadata = json_decode(File::get($metadataPath), true) ?: [];
            abort_unless(($metadata['project_uid'] ?? $projectUid) === $projectUid, 404, 'Project not found.');
        }

        return $directory;
    }
}

if (! function_exists('agent_normalize_relative_path')) {
    function agent_normalize_relative_path(?string $path): string
    {
        $path = trim(str_replace('\\', '/', (string) $path));
        $path = ltrim($path, '/');

        if ($path === '' || $path === '.') {
            return '';
        }

        $segments = array_values(array_filter(explode('/', $path), fn ($segment) => $segment !== ''));
        foreach ($segments as $segment) {
            abort_if($segment === '.' || $segment === '..' || str_contains($segment, "\0"), 422, 'Invalid file path.');
        }

        return implode('/', $segments);
    }
}

if (! function_exists('agent_project_safe_path')) {
    function agent_project_safe_path(string $projectDirectory, ?string $relativePath, bool $forNewFile = false): array
    {
        $root = realpath($projectDirectory);
        abort_unless($root !== false, 404, 'Project directory not found.');

        $relativePath = agent_normalize_relative_path($relativePath);
        $target = $relativePath === '' ? $root : "{$root}/{$relativePath}";
        $resolved = realpath($target);

        if ($resolved === false && $forNewFile) {
            $parent = realpath(dirname($target));
            abort_unless($parent !== false, 422, 'Parent directory not found.');
            abort_unless(str_starts_with($parent, $root.DIRECTORY_SEPARATOR) || $parent === $root, 422, 'File path leaves project root.');

            return [$target, $relativePath];
        }

        abort_unless($resolved !== false, 404, 'File path not found.');
        abort_unless(str_starts_with($resolved, $root.DIRECTORY_SEPARATOR) || $resolved === $root, 422, 'File path leaves project root.');

        return [$resolved, $relativePath];
    }
}

if (! function_exists('agent_file_hidden_from_browser')) {
    function agent_file_hidden_from_browser(string $relativePath, bool $isDirectory): bool
    {
        // The project file browser is an operator tool, so it intentionally
        // shows dotfiles, build output, dependency folders, and agent metadata.
        return false;
    }
}

if (! function_exists('agent_directory_entries')) {
    function agent_directory_entries(string $directory): array
    {
        $entries = scandir($directory) ?: [];

        return collect($entries)
            ->reject(fn ($entry) => in_array($entry, ['.', '..'], true))
            ->map(fn ($entry) => "{$directory}/{$entry}")
            ->values()
            ->all();
    }
}

if (! function_exists('agent_file_tree_node')) {
    function agent_file_tree_node(string $path, string $projectDirectory): array
    {
        $root = realpath($projectDirectory);
        $resolved = realpath($path);
        abort_unless($root !== false && $resolved !== false, 404, 'File not found.');

        $relative = ltrim(str_replace($root, '', $resolved), DIRECTORY_SEPARATOR);
        $relative = str_replace(DIRECTORY_SEPARATOR, '/', $relative);
        $isDirectory = File::isDirectory($resolved);
        $children = $isDirectory
            ? collect(agent_directory_entries($resolved))
                ->take(1)
                ->isNotEmpty()
            : false;

        return [
            'name' => basename($resolved),
            'path' => $relative,
            'absolutePath' => $resolved,
            'type' => $isDirectory ? 'directory' : 'file',
            'extension' => $isDirectory ? null : strtolower(pathinfo($resolved, PATHINFO_EXTENSION)),
            'size' => $isDirectory ? null : File::size($resolved),
            'modifiedAt' => date('M j, Y g:i A', File::lastModified($resolved)),
            'hasChildren' => $children,
        ];
    }
}

if (! function_exists('agent_git_status_payload')) {
    function agent_git_status_payload(string $projectRoot): array
    {
        $run = fn (array $command) => Process::timeout(20)
            ->path($projectRoot)
            ->run($command);

        $isGitRepo = File::isDirectory("{$projectRoot}/.git")
            || $run(['git', 'rev-parse', '--is-inside-work-tree'])->successful();

        if (! $isGitRepo) {
            return [
                'isGitRepo' => false,
                'branch' => 'Not a git repository',
                'upstream' => null,
                'remote' => null,
                'dirtyFiles' => 0,
                'stagedFiles' => 0,
                'unstagedFiles' => 0,
                'untrackedFiles' => 0,
                'ahead' => 0,
                'behind' => 0,
                'commitCount' => 0,
                'lastCommit' => null,
                'clean' => true,
                'lastCheckedAt' => now()->toDateTimeString(),
            ];
        }

        $branch = trim($run(['git', 'branch', '--show-current'])->output()) ?: 'Detached HEAD';
        $remote = trim($run(['git', 'remote', 'get-url', 'origin'])->output()) ?: null;
        $upstreamCheck = $run(['git', 'rev-parse', '--abbrev-ref', '--symbolic-full-name', '@{u}']);
        $upstream = $upstreamCheck->successful() ? trim($upstreamCheck->output()) : null;
        $ahead = 0;
        $behind = 0;

        if ($upstream) {
            $syncCheck = $run(['git', 'rev-list', '--left-right', '--count', "HEAD...{$upstream}"]);
            if ($syncCheck->successful()) {
                [$ahead, $behind] = array_pad(
                    array_map('intval', preg_split('/\s+/', trim($syncCheck->output())) ?: []),
                    2,
                    0,
                );
            }
        }

        $statusLines = collect(explode("\n", trim($run([
            'git',
            'status',
            '--porcelain=v1',
            '--',
            '.',
            ':(exclude).agent/terminal',
        ])->output())))
            ->filter(fn ($line) => trim($line) !== '')
            ->values();
        $stagedFiles = $statusLines
            ->filter(fn ($line) => strlen($line) >= 2 && $line[0] !== ' ' && ! str_starts_with($line, '??'))
            ->count();
        $unstagedFiles = $statusLines
            ->filter(fn ($line) => strlen($line) >= 2 && $line[1] !== ' ' && ! str_starts_with($line, '??'))
            ->count();
        $untrackedFiles = $statusLines
            ->filter(fn ($line) => str_starts_with($line, '??'))
            ->count();
        $commitCountCheck = $run(['git', 'rev-list', '--count', 'HEAD']);
        $lastCommitCheck = $run(['git', 'log', '-1', '--pretty=format:%h %cr %s']);

        return [
            'isGitRepo' => true,
            'branch' => $branch,
            'upstream' => $upstream,
            'remote' => $remote,
            'dirtyFiles' => $statusLines->count(),
            'stagedFiles' => $stagedFiles,
            'unstagedFiles' => $unstagedFiles,
            'untrackedFiles' => $untrackedFiles,
            'ahead' => $ahead,
            'behind' => $behind,
            'commitCount' => $commitCountCheck->successful() ? (int) trim($commitCountCheck->output()) : 0,
            'lastCommit' => $lastCommitCheck->successful() ? trim($lastCommitCheck->output()) : null,
            'clean' => $statusLines->isEmpty(),
            'lastCheckedAt' => now()->toDateTimeString(),
        ];
    }
}

Route::get('/api/codex/status', function (Request $request) {
    abort_unless($request->user(), 401);

    $path = implode(':', array_filter([
        env('CODEX_CLI_BIN_DIR'),
        '/Users/itm4/.homebrew/bin',
        '/opt/homebrew/bin',
        '/usr/local/bin',
        getenv('PATH'),
    ]));

    $run = fn (string $command) => Process::timeout(12)
        ->env(['PATH' => $path])
        ->run(['bash', '-lc', $command]);

    $binaryCheck = $run('command -v codex');
    $installed = $binaryCheck->successful();
    $binary = trim($binaryCheck->output());
    $version = null;
    $loginStatus = 'Codex CLI is not installed yet.';
    $authenticated = false;

    if ($installed) {
        $versionCheck = $run('codex --version 2>&1');
        $statusCheck = $run('codex login status 2>&1');

        $version = trim($versionCheck->output() ?: $versionCheck->errorOutput());
        $loginStatus = trim($statusCheck->output() ?: $statusCheck->errorOutput());
        $authenticated = $statusCheck->successful()
            && str_contains(strtolower($loginStatus), 'logged in');
    }

    $usage = [
        'weeklyRemainingPercent' => null,
        'weeklyRemainingLabel' => $authenticated ? 'Usage unavailable' : 'Login required',
        'rateLimitLabel' => $authenticated ? 'Logged in with ChatGPT' : 'Login required',
        'resetLabel' => $authenticated ? 'Usage API unavailable' : 'Login required',
        'raw' => $authenticated
            ? 'Codex CLI is logged in, but usage could not be read yet.'
            : 'Login is required before usage can be checked.',
        'lastCheckedAt' => now()->toDateTimeString(),
    ];

    if ($installed && $authenticated) {
        $initialize = json_encode([
            'jsonrpc' => '2.0',
            'id' => 1,
            'method' => 'initialize',
            'params' => [
                'clientInfo' => [
                    'name' => 'agent-console',
                    'version' => '0.1.0',
                ],
            ],
        ], JSON_UNESCAPED_SLASHES);
        $usageRequest = json_encode([
            'jsonrpc' => '2.0',
            'id' => 2,
            'method' => 'account/usage/read',
            'params' => (object) [],
        ], JSON_UNESCAPED_SLASHES);
        $rateLimitRequest = json_encode([
            'jsonrpc' => '2.0',
            'id' => 3,
            'method' => 'account/rateLimits/read',
            'params' => (object) [],
        ], JSON_UNESCAPED_SLASHES);
        $rpcCommand = implode(' ', [
            '{',
            'printf %s\\\\n '.escapeshellarg($initialize).';',
            'sleep 0.3;',
            'printf %s\\\\n '.escapeshellarg($usageRequest).';',
            'printf %s\\\\n '.escapeshellarg($rateLimitRequest).';',
            'sleep 2;',
            '}',
            '| codex app-server --stdio 2>&1',
        ]);

        $usageCheck = $run($rpcCommand);
        $usageOutput = trim($usageCheck->output() ?: $usageCheck->errorOutput());
        $usageResponse = null;
        $rateLimitResponse = null;

        foreach (explode("\n", $usageOutput) as $line) {
            $line = trim($line);
            if (! str_starts_with($line, '{')) {
                continue;
            }

            $message = json_decode($line, true);
            if (! is_array($message) || ! isset($message['id'])) {
                continue;
            }

            if ((int) $message['id'] === 2) {
                $usageResponse = $message['result'] ?? null;
            }

            if ((int) $message['id'] === 3) {
                $rateLimitResponse = $message['result'] ?? null;
            }
        }

        $rateLimit = $rateLimitResponse['rateLimits'] ?? null;
        $primary = $rateLimit['primary'] ?? null;
        $usedPercent = is_numeric($primary['usedPercent'] ?? null)
            ? (int) $primary['usedPercent']
            : null;
        $remainingPercent = $usedPercent === null
            ? null
            : max(0, 100 - $usedPercent);
        $resetAt = is_numeric($primary['resetsAt'] ?? null)
            ? \Illuminate\Support\Carbon::createFromTimestamp((int) $primary['resetsAt'])
                ->timezone(config('app.timezone'))
            : null;
        $windowMinutes = (int) ($primary['windowDurationMins'] ?? 0);
        $windowLabel = $windowMinutes >= 1440
            ? round($windowMinutes / 1440).' day'
            : ($windowMinutes > 0 ? "{$windowMinutes} min" : 'current');

        if ($remainingPercent !== null) {
            $usage = [
                'weeklyRemainingPercent' => $remainingPercent,
                'weeklyRemainingLabel' => "{$remainingPercent}% weekly remaining",
                'usedPercent' => $usedPercent,
                'usedLabel' => "{$usedPercent}% used",
                'rateLimitLabel' => "{$usedPercent}% used in {$windowLabel} window",
                'resetLabel' => $resetAt ? 'Resets '.$resetAt->format('M j, Y g:i A') : 'Reset time unavailable',
                'planType' => $rateLimit['planType'] ?? null,
                'limitId' => $rateLimit['limitId'] ?? null,
                'rateLimitReachedType' => $rateLimit['rateLimitReachedType'] ?? null,
                'resetCreditsAvailable' => $rateLimitResponse['rateLimitResetCredits']['availableCount'] ?? 0,
                'tokenSummary' => $usageResponse['summary'] ?? null,
                'dailyUsageBuckets' => $usageResponse['dailyUsageBuckets'] ?? [],
                'raw' => json_encode([
                    'rateLimits' => $rateLimitResponse,
                    'usage' => $usageResponse,
                ], JSON_PRETTY_PRINT | JSON_UNESCAPED_SLASHES),
                'lastCheckedAt' => now()->toDateTimeString(),
            ];
        } else {
            $usage['raw'] = $usageOutput ?: 'No app-server usage response was returned.';
        }
    }

    $nodeCheck = $run('command -v node');
    $npmCheck = $run('command -v npm');
    $playwrightCheck = $run('command -v playwright && playwright --version || npx --no-install playwright --version 2>/dev/null');
    $chromiumCheck = $run('test -d "$HOME/Library/Caches/ms-playwright" || test -d "$HOME/.cache/ms-playwright"');
    $tools = [
        'node' => [
            'installed' => $nodeCheck->successful(),
            'binary' => trim($nodeCheck->output()) ?: null,
        ],
        'npm' => [
            'installed' => $npmCheck->successful(),
            'binary' => trim($npmCheck->output()) ?: null,
        ],
        'playwright' => [
            'installed' => $playwrightCheck->successful(),
            'version' => trim($playwrightCheck->output() ?: $playwrightCheck->errorOutput()) ?: null,
        ],
        'playwrightBrowsers' => [
            'installed' => $chromiumCheck->successful(),
            'status' => $chromiumCheck->successful()
                ? 'Browser cache detected'
                : 'Run playwright install chromium',
        ],
    ];

    return response()->json([
        'installed' => $installed,
        'authenticated' => $authenticated,
        'binary' => $binary ?: null,
        'version' => $version ?: null,
        'loginStatus' => $loginStatus,
        'tools' => $tools,
        'usage' => $usage,
        'commands' => [
            'install' => 'npm install -g @openai/codex',
            'installTools' => 'npm install -g playwright && playwright install chromium',
            'verify' => 'codex --version && codex doctor --summary',
            'verifyTools' => 'node --version && npm --version && npx playwright --version',
            'loginBrowser' => 'codex login',
            'loginDevice' => 'codex login --device-auth',
            'loginApiKey' => 'printenv OPENAI_API_KEY | codex login --with-api-key',
            'loginStatus' => 'codex login status',
            'usage' => 'codex then /usage',
            'status' => 'codex then /status',
        ],
    ]);
});

Route::get('/api/projects', function (Request $request) {
    abort_unless($request->user(), 401);

    $projectRoot = base_path('agent_projects');
    File::ensureDirectoryExists($projectRoot, 0755, true);
    $resync = app(AgentProjectResync::class);

    $run = fn (array $command, string $cwd = null) => Process::timeout(8)
        ->path($cwd ?: base_path())
        ->run($command);

    $findProjectUid = function (string $slug): string {
        $keyRoot = storage_path('app/codex-project-keys');
        if (! File::isDirectory($keyRoot)) {
            return "prj-{$slug}";
        }

        foreach (File::directories($keyRoot) as $directory) {
            $publicKeyPath = "{$directory}/deploy_key.pub";
            if (! File::exists($publicKeyPath)) {
                continue;
            }

            $publicKey = trim(File::get($publicKeyPath));
            if (preg_match('/'.preg_quote($slug, '/').'-(prj-[A-Za-z0-9_-]+)@agent-console$/', $publicKey, $match)) {
                return $match[1];
            }
        }

        return "prj-{$slug}";
    };

    $projects = collect(File::directories($projectRoot))
        ->map(function (string $directory) use ($findProjectUid, $resync, $run) {
            $slug = basename($directory);
            $metadataPath = "{$directory}/.agent/project.json";
            $metadata = File::exists($metadataPath)
                ? (json_decode(File::get($metadataPath), true) ?: [])
                : [];
            $projectUid = $metadata['project_uid'] ?? $findProjectUid($slug);
            $name = $metadata['name'] ?? str($slug)->replace('-', ' ')->title()->value();
            $isGitRepo = File::isDirectory("{$directory}/.git");
            $repo = $isGitRepo
                ? trim($run(['git', 'config', '--get', 'remote.origin.url'], $directory)->output())
                : null;
            $branch = $isGitRepo
                ? trim($run(['git', 'branch', '--show-current'], $directory)->output())
                : null;
            $agentBranchResult = $isGitRepo
                ? $run(['bash', '-lc', "git branch --format='%(refname:short)' | grep '^codex/' | head -1"], $directory)
                : null;
            $agentBranch = $agentBranchResult ? trim($agentBranchResult->output()) : '';
            $agentBranch = $metadata['agent_branch'] ?? $agentBranch;
            $gitUserName = $isGitRepo
                ? trim($run(['git', 'config', '--get', 'user.name'], $directory)->output())
                : '';
            $gitUserEmail = $isGitRepo
                ? trim($run(['git', 'config', '--get', 'user.email'], $directory)->output())
                : '';
            $taskDirectory = "{$directory}/.agent/tasks";
            $tasks = collect(agent_task_file_records($taskDirectory))
                ->map(fn ($taskFile) => agent_build_task_payload(
                    $taskFile['path'],
                    $taskFile['sequence'],
                ))
                ->all();
            $queuedTasks = collect($tasks)
                ->filter(fn ($task) => in_array($task['status'], ['Queued', 'Running', 'Needs Approval'], true))
                ->count();
            $completedTasks = collect($tasks)
                ->filter(fn ($task) => $task['status'] === 'Completed')
                ->count();
            $failedTasks = collect($tasks)
                ->filter(fn ($task) => in_array($task['status'], ['Failed', 'Needs Approval'], true))
                ->count();
            $totalTasks = count($tasks);
            $hasRunningTask = collect($tasks)->contains(fn ($task) => $task['status'] === 'Running');
            $needsAttention = collect($tasks)->contains(fn ($task) => in_array($task['status'], ['Failed', 'Needs Approval'], true));
            $hasQueuedTask = collect($tasks)->contains(fn ($task) => $task['status'] === 'Queued');
            $projectStatus = $hasRunningTask
                ? 'Running'
                : ($needsAttention
                    ? 'Needs Attention'
                    : ($hasQueuedTask ? 'Queued' : ($isGitRepo ? 'Idle' : 'Offline')));
            $projectStatusTone = match ($projectStatus) {
                'Running' => 'emerald',
                'Needs Attention' => 'amber',
                'Queued' => 'sky',
                'Offline' => 'rose',
                default => 'slate',
            };
            $progress = match (true) {
                $totalTasks > 0 => (int) round(($completedTasks / $totalTasks) * 100),
                $projectStatus === 'Running' => 50,
                $projectStatus === 'Queued' => 25,
                $projectStatus === 'Needs Attention' => 10,
                $isGitRepo => 0,
                default => 0,
            };
            $terminalLogPath = "{$directory}/.agent/terminal/terminal.log";
            $terminalLines = File::exists($terminalLogPath)
                ? collect(explode("\n", File::get($terminalLogPath)))
                    ->filter(fn ($line) => trim($line) !== '')
                    ->take(-120)
                    ->values()
                    ->all()
                : [
                    "$ cd {$directory}",
                    '$ git status --short',
                    "$ tmux attach -t codex-{$slug}",
                ];

            return [
                'id' => $projectUid,
                'projectUid' => $projectUid,
                'slug' => $slug,
                'name' => $name,
                'description' => ($metadata['description'] ?? null) ?: ($repo
                    ? 'GitHub SSH project workspace managed by Codex agents.'
                    : 'Local project workspace managed by Codex agents.'),
                'stack' => ['GitHub SSH', 'Codex CLI', 'tmux'],
                'status' => $projectStatus,
                'statusTone' => $projectStatusTone,
                'branch' => $branch ?: 'main',
                'agentBranch' => $agentBranch ?: "codex/{$slug}",
                'gitUserName' => $gitUserName ?: 'Not configured',
                'gitUserEmail' => $gitUserEmail ?: '',
                'activeAgents' => $hasRunningTask ? 1 : 0,
                'queuedTasks' => $queuedTasks,
                'completedTasks' => $completedTasks,
                'failedTasks' => $failedTasks,
                'totalTasks' => $totalTasks,
                'progress' => $progress,
                'lastActivity' => date('M j, Y g:i A', File::lastModified($directory)),
                'githubSshUrl' => $repo ?: 'No repository connected',
                'directoryPath' => $directory,
                'tmuxSession' => "codex-{$slug}",
                'tasks' => $tasks,
                'terminalLines' => $terminalLines,
                'activityLogs' => [
                    'Project loaded from backend agent_projects directory',
                    $repo ? "Git remote detected: {$repo}" : 'No Git remote detected yet',
                    "Workspace path: {$directory}",
                ],
                'resync' => $resync->status($slug),
                'lastLogRefresh' => 'Not refreshed yet',
            ];
        })
        ->sortByDesc('lastActivity')
        ->values()
        ->all();

    return response()->json(['projects' => $projects]);
});

Route::post('/api/projects/generate-ssh-key', function (Request $request) {
    abort_unless($request->user(), 401);

    $data = $request->validate([
        'project_uid' => ['required', 'string', 'regex:/^prj-[A-Za-z0-9_-]+$/'],
        'slug' => ['nullable', 'string', 'max:80'],
        'force' => ['nullable', 'boolean'],
    ]);

    $projectUid = $data['project_uid'];
    $slug = str($data['slug'] ?? $projectUid)
        ->lower()
        ->replaceMatches('/[^a-z0-9-]+/', '-')
        ->trim('-')
        ->value() ?: $projectUid;
    $keyDirectory = storage_path("app/codex-project-keys/{$projectUid}");
    $privateKeyPath = "{$keyDirectory}/deploy_key";
    $publicKeyPath = "{$privateKeyPath}.pub";

    File::ensureDirectoryExists($keyDirectory, 0700, true);

    if (($data['force'] ?? false) === true) {
        File::delete([$privateKeyPath, $publicKeyPath]);
    }

    if (! File::exists($publicKeyPath)) {
        $result = Process::timeout(10)->run([
            'ssh-keygen',
            '-q',
            '-t',
            'ed25519',
            '-C',
            "{$slug}-{$projectUid}@agent-console",
            '-f',
            $privateKeyPath,
            '-N',
            '',
        ]);

        if (! $result->successful()) {
            return response()->json([
                'message' => trim($result->errorOutput() ?: $result->output())
                    ?: 'Unable to generate SSH key.',
            ], 422);
        }

        chmod($privateKeyPath, 0600);
        chmod($publicKeyPath, 0644);
    }

    $fingerprint = Process::timeout(5)->run([
        'ssh-keygen',
        '-lf',
        $publicKeyPath,
    ]);

    return response()->json([
        'publicKey' => trim(File::get($publicKeyPath)),
        'fingerprint' => trim($fingerprint->output()),
        'privateKeyPath' => $privateKeyPath,
        'publicKeyPath' => $publicKeyPath,
    ]);
});

Route::post('/api/projects', function (Request $request) {
    abort_unless($request->user(), 401);

    $data = $request->validate([
        'project_uid' => ['required', 'string', 'regex:/^prj-[A-Za-z0-9_-]+$/'],
        'project_slug' => ['required', 'string', 'regex:/^[a-z0-9-]+$/', 'max:100'],
        'name' => ['required', 'string', 'max:180'],
        'description' => ['nullable', 'string', 'max:500'],
        'github_ssh_url' => ['required', 'string', 'regex:/^git@[\w.-]+:[\w.\/-]+\.git$/'],
        'base_branch' => ['required', 'string', 'max:120', 'not_regex:/\s/'],
        'agent_branch' => ['required', 'string', 'max:120', 'not_regex:/\s/'],
        'git_user_name' => ['required', 'string', 'max:120'],
        'git_user_email' => ['required', 'email', 'max:180'],
    ]);

    if ($data['github_ssh_url'] === 'git@github.com:your-org/your-repo.git') {
        return response()->json([
            'message' => 'Use the real GitHub SSH repository URL before creating the project.',
        ], 422);
    }

    $projectRoot = base_path('agent_projects');
    $projectDirectory = "{$projectRoot}/{$data['project_slug']}";
    $keyDirectory = storage_path("app/codex-project-keys/{$data['project_uid']}");
    $privateKeyPath = "{$keyDirectory}/deploy_key";
    $sessionName = "codex-{$data['project_slug']}";

    if (! File::exists($privateKeyPath)) {
        return response()->json([
            'message' => 'Generate the project SSH key before creating the project.',
        ], 422);
    }

    if (File::isDirectory($projectDirectory) && ! File::isDirectory("{$projectDirectory}/.git")) {
        $directoryEntries = array_values(array_diff(scandir($projectDirectory) ?: [], ['.', '..']));
        if (count($directoryEntries) > 0) {
            return response()->json([
                'message' => 'Project directory already exists and is not a Git repository.',
            ], 422);
        }
    }

    File::ensureDirectoryExists($projectRoot, 0755, true);

    $path = implode(':', array_filter([
        env('CODEX_CLI_BIN_DIR'),
        '/Users/itm4/.homebrew/bin',
        '/opt/homebrew/bin',
        '/usr/local/bin',
        getenv('PATH'),
    ]));
    $sshCommand = 'ssh -i '.escapeshellarg($privateKeyPath).' -o IdentitiesOnly=yes -o StrictHostKeyChecking=accept-new';
    $run = fn (array $command, string $cwd = null) => Process::timeout(180)
        ->path($cwd ?: base_path())
        ->env([
            'GIT_SSH_COMMAND' => $sshCommand,
            'PATH' => $path,
        ])
        ->run($command);

    if (! File::isDirectory("{$projectDirectory}/.git")) {
        $clone = $run(['git', 'clone', $data['github_ssh_url'], $projectDirectory]);

        if (! $clone->successful()) {
            if (File::isDirectory($projectDirectory)) {
                File::deleteDirectory($projectDirectory);
            }

            return response()->json([
                'message' => trim($clone->errorOutput() ?: $clone->output()) ?: 'Unable to clone GitHub repository.',
            ], 422);
        }
    }

    $configName = $run(['git', 'config', 'user.name', $data['git_user_name']], $projectDirectory);
    $configEmail = $run(['git', 'config', 'user.email', $data['git_user_email']], $projectDirectory);
    $configSsh = $run(['git', 'config', 'core.sshCommand', $sshCommand], $projectDirectory);

    if (! $configName->successful() || ! $configEmail->successful() || ! $configSsh->successful()) {
        return response()->json(['message' => 'Unable to write Git configuration.'], 422);
    }

    $checkoutCommand = implode(' ', [
        'git fetch origin '.escapeshellarg($data['base_branch']).' || true',
        '&& (git checkout '.escapeshellarg($data['base_branch'])
            .' || git checkout -B '.escapeshellarg($data['base_branch'])
            .' origin/'.escapeshellarg($data['base_branch'])
            .' || git checkout -B '.escapeshellarg($data['base_branch']).')',
        '&& git checkout -B '.escapeshellarg($data['agent_branch']),
    ]);
    $checkout = $run(['bash', '-lc', $checkoutCommand], $projectDirectory);

    if (! $checkout->successful()) {
        return response()->json([
            'message' => trim($checkout->errorOutput() ?: $checkout->output()) ?: 'Unable to prepare project branches.',
        ], 422);
    }

    $agentDirectory = "{$projectDirectory}/.agent";
    File::ensureDirectoryExists("{$agentDirectory}/tasks", 0755, true);
    File::ensureDirectoryExists("{$agentDirectory}/runs", 0755, true);
    File::ensureDirectoryExists("{$agentDirectory}/terminal", 0755, true);
    File::put("{$agentDirectory}/project.json", json_encode([
        'project_uid' => $data['project_uid'],
        'project_slug' => $data['project_slug'],
        'name' => $data['name'],
        'description' => $data['description'] ?? '',
        'github_ssh_url' => $data['github_ssh_url'],
        'base_branch' => $data['base_branch'],
        'agent_branch' => $data['agent_branch'],
        'git_user_name' => $data['git_user_name'],
        'git_user_email' => $data['git_user_email'],
        'tmux_session' => $sessionName,
        'created_at' => now()->toIso8601String(),
    ], JSON_PRETTY_PRINT | JSON_UNESCAPED_SLASHES));
    File::put("{$agentDirectory}/terminal/terminal.log", implode("\n", [
        '$ git clone '.$data['github_ssh_url'].' '.$projectDirectory,
        '$ git config user.name "'.$data['git_user_name'].'"',
        '$ git config user.email "'.$data['git_user_email'].'"',
        '$ git checkout -B '.$data['agent_branch'],
        'Project workspace created at '.now()->toDateTimeString(),
        '',
    ]));

    $tmuxCheck = Process::timeout(5)
        ->env(['PATH' => $path])
        ->run(['bash', '-lc', 'command -v tmux']);

    if ($tmuxCheck->successful()) {
        Process::timeout(8)
            ->path($projectDirectory)
            ->env(['PATH' => $path])
            ->run(['bash', '-lc', 'tmux has-session -t '.escapeshellarg($sessionName).' || tmux new-session -d -s '.escapeshellarg($sessionName).' -c '.escapeshellarg($projectDirectory)]);
    }

    return response()->json([
        'message' => 'Project created.',
        'project' => [
            'id' => $data['project_uid'],
            'projectUid' => $data['project_uid'],
            'slug' => $data['project_slug'],
            'name' => $data['name'],
            'description' => $data['description'] ?: 'GitHub SSH project workspace managed by Codex agents.',
            'stack' => ['GitHub SSH', 'Codex CLI', 'tmux'],
            'status' => 'Idle',
            'statusTone' => 'slate',
            'branch' => $data['base_branch'],
            'agentBranch' => $data['agent_branch'],
            'gitUserName' => $data['git_user_name'],
            'gitUserEmail' => $data['git_user_email'],
            'activeAgents' => 0,
            'queuedTasks' => 0,
            'completedTasks' => 0,
            'failedTasks' => 0,
            'totalTasks' => 0,
            'progress' => 0,
            'lastActivity' => 'Just now',
            'githubSshUrl' => $data['github_ssh_url'],
            'directoryPath' => $projectDirectory,
            'tmuxSession' => $sessionName,
            'tasks' => [],
            'terminalLines' => [
                '$ git clone '.$data['github_ssh_url'].' '.$projectDirectory,
                '$ git checkout -B '.$data['agent_branch'],
                'Project workspace created.',
            ],
            'activityLogs' => [
                'Project created from New Project wizard',
                'Git remote detected: '.$data['github_ssh_url'],
                'Workspace path: '.$projectDirectory,
            ],
            'lastLogRefresh' => 'Not refreshed yet',
        ],
    ]);
});

Route::patch('/api/projects/{projectUid}/connection', function (Request $request, string $projectUid) {
    abort_unless($request->user(), 401);

    if (! preg_match('/^prj-[A-Za-z0-9_-]+$/', $projectUid)) {
        return response()->json(['message' => 'Invalid project id.'], 422);
    }

    $data = $request->validate([
        'project_slug' => ['required', 'string', 'regex:/^[a-z0-9-]+$/', 'max:100'],
        'github_ssh_url' => ['required', 'string', 'regex:/^git@[\w.-]+:[\w.\/-]+\.git$/'],
        'git_user_name' => ['required', 'string', 'max:120'],
        'git_user_email' => ['required', 'email', 'max:180'],
    ]);

    if ($data['github_ssh_url'] === 'git@github.com:your-org/your-repo.git') {
        return response()->json([
            'message' => 'Use the real GitHub SSH repository URL.',
        ], 422);
    }

    $projectDirectory = base_path("agent_projects/{$data['project_slug']}");
    if (! File::isDirectory($projectDirectory)) {
        return response()->json(['message' => 'Project directory was not found.'], 404);
    }

    $path = implode(':', array_filter([
        env('CODEX_CLI_BIN_DIR'),
        '/Users/itm4/.homebrew/bin',
        '/opt/homebrew/bin',
        '/usr/local/bin',
        getenv('PATH'),
    ]));
    $privateKeyPath = storage_path("app/codex-project-keys/{$projectUid}/deploy_key");
    $sshCommand = File::exists($privateKeyPath)
        ? 'ssh -i '.escapeshellarg($privateKeyPath).' -o IdentitiesOnly=yes -o StrictHostKeyChecking=accept-new'
        : null;
    $run = fn (array $command) => Process::timeout(30)
        ->path($projectDirectory)
        ->env(['PATH' => $path])
        ->run($command);

    if (File::isDirectory("{$projectDirectory}/.git")) {
        $remoteCheck = $run(['git', 'remote', 'get-url', 'origin']);
        $remote = $remoteCheck->successful()
            ? $run(['git', 'remote', 'set-url', 'origin', $data['github_ssh_url']])
            : $run(['git', 'remote', 'add', 'origin', $data['github_ssh_url']]);

        $configName = $run(['git', 'config', 'user.name', $data['git_user_name']]);
        $configEmail = $run(['git', 'config', 'user.email', $data['git_user_email']]);
        $configSsh = $sshCommand
            ? $run(['git', 'config', 'core.sshCommand', $sshCommand])
            : null;

        if (! $remote->successful() || ! $configName->successful() || ! $configEmail->successful() || ($configSsh && ! $configSsh->successful())) {
            return response()->json([
                'message' => trim(
                    $remote->errorOutput()
                    ?: $configName->errorOutput()
                    ?: $configEmail->errorOutput()
                    ?: ($configSsh?->errorOutput() ?? '')
                ) ?: 'Unable to update Git connection.',
            ], 422);
        }
    }

    $agentDirectory = "{$projectDirectory}/.agent";
    $metadataPath = "{$agentDirectory}/project.json";
    $metadata = File::exists($metadataPath)
        ? (json_decode(File::get($metadataPath), true) ?: [])
        : [];
    File::ensureDirectoryExists($agentDirectory, 0755, true);
    File::put($metadataPath, json_encode([
        ...$metadata,
        'project_uid' => $projectUid,
        'project_slug' => $data['project_slug'],
        'github_ssh_url' => $data['github_ssh_url'],
        'git_user_name' => $data['git_user_name'],
        'git_user_email' => $data['git_user_email'],
        'updated_at' => now()->toIso8601String(),
    ], JSON_PRETTY_PRINT | JSON_UNESCAPED_SLASHES));

    File::ensureDirectoryExists("{$agentDirectory}/terminal", 0755, true);
    File::append("{$agentDirectory}/terminal/terminal.log", implode("\n", [
        '$ git remote set-url origin '.$data['github_ssh_url'],
        '$ git config user.name "'.$data['git_user_name'].'"',
        '$ git config user.email "'.$data['git_user_email'].'"',
        'Project Git connection updated at '.now()->toDateTimeString(),
        '',
    ]));

    return response()->json([
        'message' => 'Project Git connection updated.',
        'project' => [
            'id' => $projectUid,
            'projectUid' => $projectUid,
            'slug' => $data['project_slug'],
            'githubSshUrl' => $data['github_ssh_url'],
            'gitUserName' => $data['git_user_name'],
            'gitUserEmail' => $data['git_user_email'],
            'directoryPath' => $projectDirectory,
            'lastActivity' => 'Just now',
        ],
    ]);
});

Route::get('/api/projects/{projectUid}/resync', function (Request $request, string $projectUid, AgentProjectResync $resync) {
    abort_unless($request->user(), 401);
    abort_unless(preg_match('/^prj-[A-Za-z0-9_-]+$/', $projectUid), 422);

    $data = $request->validate([
        'project_slug' => ['required', 'string', 'regex:/^[a-z0-9-]+$/', 'max:100'],
    ]);

    return response()->json([
        'project_uid' => $projectUid,
        'resync' => $resync->status($data['project_slug']),
    ]);
});

Route::post('/api/projects/{projectUid}/resync/toggle', function (Request $request, string $projectUid, AgentProjectResync $resync) {
    abort_unless($request->user(), 401);
    abort_unless(preg_match('/^prj-[A-Za-z0-9_-]+$/', $projectUid), 422);

    $data = $request->validate([
        'project_slug' => ['required', 'string', 'regex:/^[a-z0-9-]+$/', 'max:100'],
        'enabled' => ['required', 'boolean'],
        'interval_seconds' => ['nullable', 'integer', 'min:60', 'max:3600'],
    ]);

    return response()->json([
        'project_uid' => $projectUid,
        'resync' => $resync->toggle(
            $data['project_slug'],
            $data['enabled'],
            $data['interval_seconds'] ?? 120,
        ),
    ]);
});

Route::post('/api/projects/{projectUid}/resync/check', function (Request $request, string $projectUid, AgentProjectResync $resync) {
    abort_unless($request->user(), 401);
    abort_unless(preg_match('/^prj-[A-Za-z0-9_-]+$/', $projectUid), 422);

    $data = $request->validate([
        'project_slug' => ['required', 'string', 'regex:/^[a-z0-9-]+$/', 'max:100'],
    ]);

    return response()->json([
        'project_uid' => $projectUid,
        'resync' => $resync->check($data['project_slug'], true),
    ]);
});

Route::get('/api/projects/{projectUid}/files/tree', function (Request $request, string $projectUid) {
    abort_unless($request->user(), 401);
    abort_unless(preg_match('/^prj-[A-Za-z0-9_-]+$/', $projectUid), 422);

    $data = $request->validate([
        'project_slug' => ['required', 'string', 'regex:/^[a-z0-9-]+$/', 'max:100'],
        'path' => ['nullable', 'string', 'max:1200'],
    ]);

    $projectDirectory = agent_project_directory($projectUid, $data['project_slug']);
    [$directory, $relativePath] = agent_project_safe_path($projectDirectory, $data['path'] ?? '');

    abort_unless(File::isDirectory($directory), 422, 'Path is not a directory.');

    $children = collect(agent_directory_entries($directory))
        ->map(fn ($entry) => agent_file_tree_node((string) $entry, $projectDirectory))
        ->sort(function ($a, $b) {
            if ($a['type'] !== $b['type']) {
                return $a['type'] === 'directory' ? -1 : 1;
            }

            return strcasecmp($a['name'], $b['name']);
        })
        ->values()
        ->all();

    return response()->json([
        'path' => $relativePath,
        'absolutePath' => realpath($directory),
        'children' => $children,
    ]);
});

Route::get('/api/projects/{projectUid}/files/read', function (Request $request, string $projectUid) {
    abort_unless($request->user(), 401);
    abort_unless(preg_match('/^prj-[A-Za-z0-9_-]+$/', $projectUid), 422);

    $data = $request->validate([
        'project_slug' => ['required', 'string', 'regex:/^[a-z0-9-]+$/', 'max:100'],
        'path' => ['required', 'string', 'max:1200'],
    ]);

    $projectDirectory = agent_project_directory($projectUid, $data['project_slug']);
    [$file, $relativePath] = agent_project_safe_path($projectDirectory, $data['path']);

    abort_unless(File::isFile($file), 422, 'Path is not a file.');
    abort_if(File::size($file) > 2 * 1024 * 1024, 422, 'File is larger than the editor limit.');

    $content = File::get($file);
    abort_if(preg_match('/[\x00-\x08\x0B\x0C\x0E-\x1F]/', $content), 422, 'Binary files cannot be edited here.');

    return response()->json([
        'file' => [
            ...agent_file_tree_node($file, $projectDirectory),
            'path' => $relativePath,
            'content' => $content,
        ],
    ]);
});

Route::post('/api/projects/{projectUid}/files/save', function (Request $request, string $projectUid) {
    abort_unless($request->user(), 401);
    abort_unless(preg_match('/^prj-[A-Za-z0-9_-]+$/', $projectUid), 422);

    $data = $request->validate([
        'project_slug' => ['required', 'string', 'regex:/^[a-z0-9-]+$/', 'max:100'],
        'path' => ['required', 'string', 'max:1200'],
        'content' => ['present', 'string', 'max:2097152'],
    ]);
    $rawPayload = json_decode($request->getContent(), true);
    $content = is_array($rawPayload) && array_key_exists('content', $rawPayload)
        ? (string) $rawPayload['content']
        : (string) $data['content'];

    $projectDirectory = agent_project_directory($projectUid, $data['project_slug']);
    [$file, $relativePath] = agent_project_safe_path($projectDirectory, $data['path']);

    abort_unless(File::isFile($file), 422, 'Path is not a file.');
    abort_if(strlen($content) > 2 * 1024 * 1024, 422, 'File content is larger than the editor limit.');
    abort_if(preg_match('/[\x00-\x08\x0B\x0C\x0E-\x1F]/', $content), 422, 'Binary content cannot be saved here.');

    $temporaryPath = $file.'.agent-tmp-'.Str::random(8);
    File::put($temporaryPath, $content);
    File::move($temporaryPath, $file);

    return response()->json([
        'message' => 'File saved.',
        'file' => [
            ...agent_file_tree_node($file, $projectDirectory),
            'path' => $relativePath,
            'content' => $content,
        ],
    ]);
});

Route::post('/api/projects/{projectUid}/files/create', function (Request $request, string $projectUid) {
    abort_unless($request->user(), 401);
    abort_unless(preg_match('/^prj-[A-Za-z0-9_-]+$/', $projectUid), 422);

    $data = $request->validate([
        'project_slug' => ['required', 'string', 'regex:/^[a-z0-9-]+$/', 'max:100'],
        'path' => ['required', 'string', 'max:1200'],
        'content' => ['nullable', 'string', 'max:2097152'],
    ]);
    $rawPayload = json_decode($request->getContent(), true);
    $content = is_array($rawPayload) && array_key_exists('content', $rawPayload)
        ? (string) $rawPayload['content']
        : (string) ($data['content'] ?? '');

    $projectDirectory = agent_project_directory($projectUid, $data['project_slug']);
    [$file, $relativePath] = agent_project_safe_path($projectDirectory, $data['path'], true);

    abort_if(File::exists($file), 422, 'A file already exists at this path.');
    abort_if(agent_file_hidden_from_browser($relativePath, false), 422, 'This path is hidden from the file editor.');
    abort_if(str_ends_with($relativePath, '/'), 422, 'Use a file path, not a directory path.');
    abort_if(strlen($content) > 2 * 1024 * 1024, 422, 'File content is larger than the editor limit.');
    abort_if(preg_match('/[\x00-\x08\x0B\x0C\x0E-\x1F]/', $content), 422, 'Binary content cannot be saved here.');

    File::put($file, $content);

    return response()->json([
        'message' => 'File created.',
        'file' => [
            ...agent_file_tree_node($file, $projectDirectory),
            'path' => $relativePath,
            'content' => $content,
        ],
    ], 201);
});

Route::post('/api/projects/{projectUid}/files/rename', function (Request $request, string $projectUid) {
    abort_unless($request->user(), 401);
    abort_unless(preg_match('/^prj-[A-Za-z0-9_-]+$/', $projectUid), 422);

    $data = $request->validate([
        'project_slug' => ['required', 'string', 'regex:/^[a-z0-9-]+$/', 'max:100'],
        'from_path' => ['required', 'string', 'max:1200'],
        'to_path' => ['required', 'string', 'max:1200'],
    ]);

    $projectDirectory = agent_project_directory($projectUid, $data['project_slug']);
    [$fromFile] = agent_project_safe_path($projectDirectory, $data['from_path']);
    [$toFile, $toRelativePath] = agent_project_safe_path($projectDirectory, $data['to_path'], true);

    abort_unless(File::isFile($fromFile), 422, 'Only files can be renamed here.');
    abort_if(File::exists($toFile), 422, 'A file already exists at the new path.');
    abort_if(agent_file_hidden_from_browser($toRelativePath, false), 422, 'This path is hidden from the file editor.');
    abort_if(str_ends_with($toRelativePath, '/'), 422, 'Use a file path, not a directory path.');

    File::move($fromFile, $toFile);
    $content = File::get($toFile);

    return response()->json([
        'message' => 'File renamed.',
        'file' => [
            ...agent_file_tree_node($toFile, $projectDirectory),
            'path' => $toRelativePath,
            'content' => $content,
        ],
    ]);
});

Route::post('/api/projects/{projectUid}/files/duplicate', function (Request $request, string $projectUid) {
    abort_unless($request->user(), 401);
    abort_unless(preg_match('/^prj-[A-Za-z0-9_-]+$/', $projectUid), 422);

    $data = $request->validate([
        'project_slug' => ['required', 'string', 'regex:/^[a-z0-9-]+$/', 'max:100'],
        'from_path' => ['required', 'string', 'max:1200'],
        'to_path' => ['required', 'string', 'max:1200'],
    ]);

    $projectDirectory = agent_project_directory($projectUid, $data['project_slug']);
    [$fromFile] = agent_project_safe_path($projectDirectory, $data['from_path']);
    [$toFile, $toRelativePath] = agent_project_safe_path($projectDirectory, $data['to_path'], true);

    abort_unless(File::isFile($fromFile), 422, 'Only files can be duplicated here.');
    abort_if(File::exists($toFile), 422, 'A file already exists at the duplicate path.');
    abort_if(agent_file_hidden_from_browser($toRelativePath, false), 422, 'This path is hidden from the file editor.');
    abort_if(str_ends_with($toRelativePath, '/'), 422, 'Use a file path, not a directory path.');
    abort_if(File::size($fromFile) > 2 * 1024 * 1024, 422, 'File is larger than the editor limit.');

    $content = File::get($fromFile);
    abort_if(preg_match('/[\x00-\x08\x0B\x0C\x0E-\x1F]/', $content), 422, 'Binary files cannot be duplicated here.');

    File::put($toFile, $content);

    return response()->json([
        'message' => 'File duplicated.',
        'file' => [
            ...agent_file_tree_node($toFile, $projectDirectory),
            'path' => $toRelativePath,
            'content' => $content,
        ],
    ], 201);
});

Route::get('/api/projects/{projectUid}/tasks/{taskId}', function (Request $request, string $projectUid, string $taskId) {
    abort_unless($request->user(), 401);
    abort_unless(preg_match('/^prj-[A-Za-z0-9_-]+$/', $projectUid), 422);
    abort_unless(preg_match('/^[A-Za-z0-9_-]+$/', $taskId), 422);

    $data = $request->validate([
        'project_slug' => ['required', 'string', 'regex:/^[a-z0-9-]+$/', 'max:100'],
    ]);

    $projectRoot = base_path("agent_projects/{$data['project_slug']}");
    $taskPath = "{$projectRoot}/.agent/tasks/{$taskId}.md";
    if (! File::exists($taskPath)) {
        return response()->json(['message' => 'Task markdown file was not found.'], 404);
    }

    $sequence = agent_task_sequence_from_file($taskPath) ?: (
        collect(agent_task_file_records("{$projectRoot}/.agent/tasks"))
            ->firstWhere('path', $taskPath)['sequence'] ?? 1
    );

    return response()->json([
        'project_uid' => $projectUid,
        'task' => agent_build_task_payload($taskPath, $sequence, true),
    ]);
});

Route::post('/api/projects/task-chat', function (Request $request) {
    abort_unless($request->user(), 401);
    @set_time_limit(240);

    $data = $request->validate([
        'project_uid' => ['required', 'string', 'regex:/^prj-[A-Za-z0-9_-]+$/'],
        'project_slug' => ['required', 'string', 'regex:/^[a-z0-9-]+$/', 'max:100'],
        'message' => ['required', 'string', 'max:20000'],
        'markdown' => ['nullable', 'string', 'max:80000'],
        'conversation' => ['nullable', 'array'],
        'model' => ['nullable', 'string', 'regex:/^[A-Za-z0-9._-]+$/', 'max:80'],
        'reasoning' => ['nullable', 'string', 'in:low,medium,high,xhigh,max,ultra'],
    ]);

    $projectRoot = base_path("agent_projects/{$data['project_slug']}");
    if (! File::isDirectory($projectRoot)) {
        return response()->json(['message' => 'Project directory was not found.'], 404);
    }

    $model = $data['model'] ?? 'gpt-5.5';
    $reasoning = $data['reasoning'] ?? 'medium';
    $path = implode(':', array_filter([
        env('CODEX_CLI_BIN_DIR'),
        '/Users/itm4/.homebrew/bin',
        '/opt/homebrew/bin',
        '/usr/local/bin',
        getenv('PATH'),
    ]));

    $codexCheck = Process::timeout(5)
        ->env(['PATH' => $path])
        ->run(['bash', '-lc', 'command -v codex']);

    if (! $codexCheck->successful()) {
        return response()->json(['message' => 'Codex CLI was not found on the backend PATH.'], 422);
    }

    $conversation = collect($data['conversation'] ?? [])
        ->take(-20)
        ->map(function ($message) {
            $role = strtoupper((string) ($message['role'] ?? 'message'));
            $content = trim((string) ($message['content'] ?? ''));

            return "{$role}:\n{$content}";
        })
        ->filter(fn (string $message) => trim($message) !== ':')
        ->implode("\n\n---\n\n");

    $prompt = implode("\n\n", [
        '# Agent Task Conversation',
        'You are helping prepare a task plan for a local agent automation project.',
        'Reply as a complete markdown document that can be placed directly into the Markdown Task Plan editor.',
        'Use the selected project workspace for read-only inspection when needed. Do not edit, create, delete, commit, push, install, or run destructive commands.',
        'If the user asks for the current project overview, inspect the project and summarize the useful state. If the user asks for a task, convert it into a clear implementation plan with acceptance criteria.',
        "Project UID: {$data['project_uid']}",
        "Project slug: {$data['project_slug']}",
        "Project workspace: {$projectRoot}",
        "Selected model: {$model}",
        "Selected reasoning: {$reasoning}",
        "Conversation so far:\n".($conversation ?: 'No previous conversation.'),
        "Current markdown editor content:\n".(($data['markdown'] ?? '') ?: 'No markdown yet.'),
        "New user message:\n{$data['message']}",
    ]);

    $chatDirectory = storage_path('app/codex-chat');
    File::ensureDirectoryExists($chatDirectory, 0755, true);
    $runId = (string) Str::uuid();
    $promptPath = "{$chatDirectory}/{$runId}.prompt.md";
    $outputPath = "{$chatDirectory}/{$runId}.answer.md";
    File::put($promptPath, $prompt);

    $command = 'cat '.escapeshellarg($promptPath)
        .' | codex exec --cd '.escapeshellarg($projectRoot)
        .' --model '.escapeshellarg($model)
        .' --config '.escapeshellarg('model_reasoning_effort="'.$reasoning.'"')
        .' --sandbox read-only'
        .' --skip-git-repo-check'
        .' --output-last-message '.escapeshellarg($outputPath)
        .' -';

    try {
        $result = Process::timeout(210)
            ->idleTimeout(180)
            ->env(['PATH' => $path])
            ->path($projectRoot)
            ->run(['bash', '-lc', $command]);
    } catch (\Symfony\Component\Process\Exception\ProcessTimedOutException $exception) {
        File::delete([$promptPath, $outputPath]);

        return response()->json([
            'message' => 'Codex chat timed out before it could finish.',
            'output' => 'The request took too long. Try a smaller prompt, lower reasoning, or submit the markdown directly as a task.',
        ], 422);
    }

    $answer = File::exists($outputPath)
        ? trim(File::get($outputPath))
        : trim($result->output() ?: $result->errorOutput());

    File::delete([$promptPath, $outputPath]);

    if (! $result->successful()) {
        return response()->json([
            'message' => 'Codex could not finish this chat response.',
            'output' => $answer,
        ], 422);
    }

    return response()->json([
        'answer' => $answer,
        'markdown' => $answer,
        'model' => $model,
        'reasoning' => $reasoning,
        'command' => $command,
    ]);
});

Route::post('/api/projects/task-file', function (Request $request) {
    abort_unless($request->user(), 401);

    $data = $request->validate([
        'project_uid' => ['required', 'string', 'regex:/^prj-[A-Za-z0-9_-]+$/'],
        'project_slug' => ['required', 'string', 'regex:/^[a-z0-9-]+$/', 'max:100'],
        'task_id' => ['required', 'string', 'regex:/^[A-Za-z0-9_-]+$/'],
        'title' => ['required', 'string', 'max:180'],
        'markdown' => ['required', 'string', 'max:80000'],
        'conversation' => ['nullable', 'array'],
        'model' => ['nullable', 'string', 'regex:/^[A-Za-z0-9._-]+$/', 'max:80'],
        'reasoning' => ['nullable', 'string', 'in:low,medium,high,xhigh,max,ultra'],
    ]);

    $model = $data['model'] ?? 'gpt-5.5';
    $reasoning = $data['reasoning'] ?? 'medium';
    $projectRoot = base_path("agent_projects/{$data['project_slug']}");
    $taskDirectory = "{$projectRoot}/.agent/tasks";

    File::ensureDirectoryExists($taskDirectory, 0755, true);
    $sequence = agent_next_task_sequence($taskDirectory);
    $taskId = agent_serial_task_id($data['title'], $sequence, $taskDirectory);
    $taskPath = "{$taskDirectory}/{$taskId}.md";
    $conversationPath = "{$taskDirectory}/{$taskId}.conversation.json";
    $runnerCommand = 'cat '.escapeshellarg($taskPath)
        .' | codex exec --cd '.escapeshellarg($projectRoot)
        .' --model '.escapeshellarg($model)
        .' --config '.escapeshellarg('model_reasoning_effort="'.$reasoning.'"')
        .' --dangerously-bypass-approvals-and-sandbox -';

    File::put($taskPath, $data['markdown']);
    File::put($conversationPath, json_encode([
        'project_uid' => $data['project_uid'],
        'task_id' => $taskId,
        'requested_task_id' => $data['task_id'],
        'title' => $data['title'],
        'sequence' => $sequence,
        'model' => $model,
        'reasoning' => $reasoning,
        'conversation' => $data['conversation'] ?? [],
        'saved_at' => now()->toIso8601String(),
    ], JSON_PRETTY_PRINT | JSON_UNESCAPED_SLASHES));

    return response()->json([
        'projectRoot' => $projectRoot,
        'taskId' => $taskId,
        'taskPath' => $taskPath,
        'conversationPath' => $conversationPath,
        'sequence' => $sequence,
        'model' => $model,
        'reasoning' => $reasoning,
        'runnerCommand' => $runnerCommand,
    ]);
});

Route::delete('/api/projects/{projectUid}/tasks/{taskId}', function (Request $request, string $projectUid, string $taskId) {
    abort_unless($request->user(), 401);
    abort_unless(preg_match('/^prj-[A-Za-z0-9_-]+$/', $projectUid), 422);
    abort_unless(preg_match('/^[A-Za-z0-9_-]+$/', $taskId), 422);

    $data = $request->validate([
        'project_slug' => ['required', 'string', 'regex:/^[a-z0-9-]+$/', 'max:100'],
    ]);

    $projectRoot = agent_project_directory($projectUid, $data['project_slug']);
    $taskPath = "{$projectRoot}/.agent/tasks/{$taskId}.md";
    if (! File::exists($taskPath)) {
        return response()->json(['message' => 'Task markdown file was not found.'], 404);
    }

    $paths = [
        $taskPath,
        "{$projectRoot}/.agent/tasks/{$taskId}.conversation.json",
        "{$projectRoot}/.agent/runs/{$taskId}.json",
        "{$projectRoot}/.agent/runs/{$taskId}.log",
        "{$projectRoot}/.agent/runs/{$taskId}.sh",
    ];

    foreach ($paths as $path) {
        if (File::exists($path)) {
            File::delete($path);
        }
    }

    return response()->json([
        'message' => 'Task deleted.',
        'taskId' => $taskId,
        'deletedPaths' => $paths,
    ]);
});

Route::post('/api/projects/run-task', function (Request $request) {
    abort_unless($request->user(), 401);

    $data = $request->validate([
        'project_uid' => ['required', 'string', 'regex:/^prj-[A-Za-z0-9_-]+$/'],
        'project_slug' => ['required', 'string', 'regex:/^[a-z0-9-]+$/', 'max:100'],
        'task_id' => ['required', 'string', 'regex:/^[A-Za-z0-9_-]+$/'],
        'title' => ['required', 'string', 'max:180'],
        'model' => ['nullable', 'string', 'regex:/^[A-Za-z0-9._-]+$/', 'max:80'],
        'reasoning' => ['nullable', 'string', 'in:low,medium,high,xhigh,max,ultra'],
    ]);

    $projectRoot = base_path("agent_projects/{$data['project_slug']}");
    $taskPath = "{$projectRoot}/.agent/tasks/{$data['task_id']}.md";
    $conversationPath = "{$projectRoot}/.agent/tasks/{$data['task_id']}.conversation.json";
    $taskMeta = File::exists($conversationPath)
        ? (json_decode(File::get($conversationPath), true) ?: [])
        : [];
    $model = $data['model'] ?? $taskMeta['model'] ?? 'gpt-5.5';
    $reasoning = $data['reasoning'] ?? $taskMeta['reasoning'] ?? 'medium';
    $runDirectory = "{$projectRoot}/.agent/runs";
    $logPath = "{$runDirectory}/{$data['task_id']}.log";
    $scriptPath = "{$runDirectory}/{$data['task_id']}.sh";
    $metaPath = "{$runDirectory}/{$data['task_id']}.json";
    $sessionName = str($data['project_slug'])->replaceMatches('/[^A-Za-z0-9_-]/', '-')->prepend('codex-')->value();
    $privateKeyPath = storage_path("app/codex-project-keys/{$data['project_uid']}/deploy_key");
    $sshCommand = File::exists($privateKeyPath)
        ? 'ssh -i '.escapeshellarg($privateKeyPath).' -o IdentitiesOnly=yes -o StrictHostKeyChecking=accept-new'
        : null;

    if (! File::isDirectory($projectRoot)) {
        return response()->json(['message' => 'Project directory was not found.'], 404);
    }

    if (! File::exists($taskPath)) {
        return response()->json(['message' => 'Task markdown file was not found.'], 404);
    }

    if (! in_array($reasoning, ['low', 'medium', 'high', 'xhigh', 'max', 'ultra'], true)) {
        $reasoning = 'medium';
    }

    if (File::isDirectory($runDirectory)) {
        foreach (File::files($runDirectory) as $runMetaFile) {
            if (! str_ends_with($runMetaFile->getFilename(), '.json')) {
                continue;
            }

            $runMeta = json_decode(File::get($runMetaFile->getPathname()), true) ?: [];
            $runningTaskId = $runMeta['task_id'] ?? $runMetaFile->getFilenameWithoutExtension();
            if ($runningTaskId === $data['task_id']) {
                continue;
            }

            $runningLogPath = $runMeta['log_path'] ?? null;
            $runningLog = $runningLogPath && File::exists($runningLogPath)
                ? File::get($runningLogPath)
                : '';

            if (($runMeta['status'] ?? null) === 'Running' && ! preg_match('/finished with status\s+\d+/', $runningLog)) {
                return response()->json([
                    'message' => "Another task is already running: ".($runMeta['title'] ?? $runningTaskId).'. Wait for it to finish before starting a new task.',
                ], 422);
            }
        }
    }

    if (File::exists($logPath)) {
        $previousLog = File::get($logPath);
        if (preg_match('/finished with status\s+0/', $previousLog)) {
            return response()->json([
                'message' => 'Completed tasks cannot be run directly. Use Retask to create a new queued task.',
            ], 422);
        }
    }

    File::ensureDirectoryExists($runDirectory, 0755, true);

    $path = implode(':', array_filter([
        env('CODEX_CLI_BIN_DIR'),
        '/Users/itm4/.homebrew/bin',
        '/opt/homebrew/bin',
        '/usr/local/bin',
        getenv('PATH'),
    ]));

    $codexCheck = Process::timeout(5)
        ->env(['PATH' => $path])
        ->run(['bash', '-lc', 'command -v codex']);

    if (! $codexCheck->successful()) {
        return response()->json(['message' => 'Codex CLI was not found on the backend PATH.'], 422);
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
        'echo "=== Codex task run started at $(date) ==="',
        'echo "Project: '.addslashes($data['project_slug']).'"',
        'echo "Task: '.addslashes($data['title']).'"',
        'echo "Model: '.addslashes($model).'"',
        'echo "Reasoning: '.addslashes($reasoning).'"',
        'echo "Workspace: '.addslashes($projectRoot).'"',
        'echo "Task file: '.addslashes($taskPath).'"',
        $sshCommand ? 'export GIT_SSH_COMMAND='.escapeshellarg($sshCommand) : 'true',
        $sshCommand ? 'git config core.sshCommand '.escapeshellarg($sshCommand) : 'true',
        'echo ""',
        $runnerCommand,
        'status=$?',
        'echo ""',
        'echo "=== Codex task run finished with status ${status} at $(date) ==="',
        'exit ${status}',
        '',
    ]);

    File::put($scriptPath, $script);
    chmod($scriptPath, 0755);
    File::put($logPath, "Queued Codex runner for {$data['title']}\n");

    $tmuxCheck = Process::timeout(5)
        ->env(['PATH' => $path])
        ->run(['bash', '-lc', 'command -v tmux']);
    $startedBy = 'background';
    $pid = null;

    if ($tmuxCheck->successful()) {
        $hasSession = Process::timeout(5)
            ->env(['PATH' => $path])
            ->run(['tmux', 'has-session', '-t', $sessionName]);

        $command = $hasSession->successful()
            ? ['tmux', 'new-window', '-t', $sessionName, '-n', $data['task_id'], $scriptPath]
            : ['tmux', 'new-session', '-d', '-s', $sessionName, '-c', $projectRoot, $scriptPath];

        $start = Process::timeout(8)
            ->env(['PATH' => $path])
            ->run($command);

        if (! $start->successful()) {
            return response()->json([
                'message' => trim($start->errorOutput() ?: $start->output()) ?: 'Unable to start tmux task runner.',
            ], 422);
        }

        $startedBy = 'tmux';
    } else {
        $start = Process::timeout(8)
            ->env(['PATH' => $path])
            ->run([
                'bash',
                '-lc',
                'nohup '.escapeshellarg($scriptPath).' >/dev/null 2>&1 & echo $!',
            ]);

        if (! $start->successful()) {
            return response()->json([
                'message' => trim($start->errorOutput() ?: $start->output()) ?: 'Unable to start background task runner.',
            ], 422);
        }

        $pid = trim($start->output());
    }

    $meta = [
        'project_uid' => $data['project_uid'],
        'project_slug' => $data['project_slug'],
        'task_id' => $data['task_id'],
        'title' => $data['title'],
        'model' => $model,
        'reasoning' => $reasoning,
        'status' => 'Running',
        'started_by' => $startedBy,
        'pid' => $pid,
        'tmux_session' => $sessionName,
        'task_path' => $taskPath,
        'log_path' => $logPath,
        'script_path' => $scriptPath,
        'runner_command' => $runnerCommand,
        'started_at' => now()->toIso8601String(),
    ];
    File::put($metaPath, json_encode($meta, JSON_PRETTY_PRINT | JSON_UNESCAPED_SLASHES));

    return response()->json([
        ...$meta,
        'meta_path' => $metaPath,
    ]);
});

Route::delete('/api/projects/{projectUid}', function (Request $request, string $projectUid) {
    abort_unless($request->user(), 401);

    if (! preg_match('/^prj-[A-Za-z0-9_-]+$/', $projectUid)) {
        return response()->json(['message' => 'Invalid project id.'], 422);
    }

    $data = $request->validate([
        'project_slug' => ['required', 'string', 'regex:/^[a-z0-9-]+$/', 'max:100'],
        'project_name' => ['required', 'string', 'max:180'],
        'confirmation' => ['required', 'string', 'max:180'],
    ]);

    if ($data['confirmation'] !== $data['project_name']) {
        return response()->json([
            'message' => 'Project confirmation did not match.',
        ], 422);
    }

    $projectRoot = base_path('agent_projects');
    File::ensureDirectoryExists($projectRoot, 0755, true);

    $projectDirectory = "{$projectRoot}/{$data['project_slug']}";
    $keyDirectory = storage_path("app/codex-project-keys/{$projectUid}");
    $sessionName = str($data['project_slug'])
        ->replaceMatches('/[^A-Za-z0-9_-]/', '-')
        ->prepend('codex-')
        ->value();

    if (! File::isDirectory($projectDirectory) && ! File::isDirectory($keyDirectory)) {
        return response()->json(['message' => 'Project directory was not found.'], 404);
    }

    $path = implode(':', array_filter([
        env('CODEX_CLI_BIN_DIR'),
        '/Users/itm4/.homebrew/bin',
        '/opt/homebrew/bin',
        '/usr/local/bin',
        getenv('PATH'),
    ]));

    $tmuxCheck = Process::timeout(5)
        ->env(['PATH' => $path])
        ->run(['bash', '-lc', 'command -v tmux']);

    $tmuxStopped = false;
    if ($tmuxCheck->successful()) {
        $tmuxStopped = Process::timeout(5)
            ->env(['PATH' => $path])
            ->run(['tmux', 'kill-session', '-t', $sessionName])
            ->successful();
    }

    $deletedProjectDirectory = File::isDirectory($projectDirectory)
        ? File::deleteDirectory($projectDirectory)
        : false;
    $deletedKeyDirectory = File::isDirectory($keyDirectory)
        ? File::deleteDirectory($keyDirectory)
        : false;

    return response()->json([
        'message' => 'Project purged permanently.',
        'project_uid' => $projectUid,
        'project_slug' => $data['project_slug'],
        'deleted' => [
            'projectDirectory' => $deletedProjectDirectory,
            'keyDirectory' => $deletedKeyDirectory,
            'tmuxSession' => $tmuxStopped,
        ],
        'paths' => [
            'projectDirectory' => $projectDirectory,
            'keyDirectory' => $keyDirectory,
        ],
    ]);
});

Route::post('/api/projects/terminal-command', function (Request $request) {
    abort_unless($request->user(), 401);

    $data = $request->validate([
        'project_slug' => ['required', 'string', 'regex:/^[a-z0-9-]+$/', 'max:100'],
        'command' => ['required', 'string', 'max:4000'],
    ]);

    $projectRoot = base_path("agent_projects/{$data['project_slug']}");
    if (! File::isDirectory($projectRoot)) {
        return response()->json(['message' => 'Project directory was not found.'], 404);
    }

    $terminalDirectory = "{$projectRoot}/.agent/terminal";
    $logPath = "{$terminalDirectory}/terminal.log";
    File::ensureDirectoryExists($terminalDirectory, 0755, true);

    $path = implode(':', array_filter([
        env('CODEX_CLI_BIN_DIR'),
        '/Users/itm4/.homebrew/bin',
        '/opt/homebrew/bin',
        '/usr/local/bin',
        getenv('PATH'),
    ]));

    File::append($logPath, "\n$ {$data['command']}\n");

    $result = Process::timeout(120)
        ->path($projectRoot)
        ->env(['PATH' => $path])
        ->run(['bash', '-lc', $data['command']]);

    $output = trim($result->output());
    $errorOutput = trim($result->errorOutput());

    if ($output !== '') {
        File::append($logPath, $output."\n");
    }

    if ($errorOutput !== '') {
        File::append($logPath, $errorOutput."\n");
    }

    File::append($logPath, "[exit {$result->exitCode()}] ".now()->toDateTimeString()."\n");

    $lines = collect(explode("\n", File::get($logPath)))
        ->filter(fn ($line) => trim($line) !== '')
        ->take(-240)
        ->values()
        ->all();

    return response()->json([
        'exitCode' => $result->exitCode(),
        'successful' => $result->successful(),
        'output' => $output,
        'errorOutput' => $errorOutput,
        'logPath' => $logPath,
        'terminalLines' => $lines,
        'message' => $result->successful() ? 'Command completed.' : 'Command failed.',
    ]);
});

Route::get('/api/projects/terminal-log', function (Request $request) {
    abort_unless($request->user(), 401);

    $data = $request->validate([
        'project_slug' => ['required', 'string', 'regex:/^[a-z0-9-]+$/', 'max:100'],
        'include_activity' => ['nullable', 'boolean'],
    ]);

    $projectRoot = base_path("agent_projects/{$data['project_slug']}");
    if (! File::isDirectory($projectRoot)) {
        return response()->json(['message' => 'Project directory was not found.'], 404);
    }

    $terminalLogPath = "{$projectRoot}/.agent/terminal/terminal.log";
    $terminalLines = File::exists($terminalLogPath)
        ? collect(explode("\n", File::get($terminalLogPath)))
            ->filter(fn ($line) => trim($line) !== '')
            ->take(-240)
            ->values()
            ->all()
        : [
            "$ cd {$projectRoot}",
            '$ git status --short',
            "$ tmux attach -t codex-{$data['project_slug']}",
        ];

    $activityLogs = [];
    if ($request->boolean('include_activity')) {
        $tmuxActivityClearedPath = "{$projectRoot}/.agent/terminal/tmux_activity_cleared_at";
        $tmuxActivityClearedAt = File::exists($tmuxActivityClearedPath)
            ? strtotime(trim(File::get($tmuxActivityClearedPath))) ?: null
            : null;
        $runDirectory = "{$projectRoot}/.agent/runs";

        $activityLogs = File::isDirectory($runDirectory)
            ? collect(File::files($runDirectory))
                ->filter(fn ($file) => str_ends_with($file->getFilename(), '.json'))
                ->filter(function ($file) use ($tmuxActivityClearedAt) {
                    if (! $tmuxActivityClearedAt) {
                        return true;
                    }

                    $meta = json_decode(File::get($file->getPathname()), true) ?: [];
                    $logPath = $meta['log_path'] ?? null;
                    $latestActivity = max(
                        $file->getMTime(),
                        $logPath && File::exists($logPath) ? File::lastModified($logPath) : 0,
                    );

                    return $latestActivity > $tmuxActivityClearedAt;
                })
                ->sortByDesc(fn ($file) => $file->getMTime())
                ->values()
                ->map(function ($file) {
                    $meta = json_decode(File::get($file->getPathname()), true) ?: [];
                    $logPath = $meta['log_path'] ?? null;
                    $logLines = $logPath && File::exists($logPath)
                        ? collect(explode("\n", File::get($logPath)))
                            ->filter(fn ($line) => trim($line) !== '')
                            ->values()
                        : collect();
                    $lastLine = $logLines->last() ?: 'No run log output yet.';
                    $errorLines = $logLines
                        ->filter(fn ($line) => str_contains(strtolower($line), 'error')
                            || str_contains(strtolower($line), 'failed')
                            || str_contains(strtolower($line), 'unexpected argument')
                            || str_contains(strtolower($line), 'could not resolve')
                            || str_contains(strtolower($line), 'operation not permitted'))
                        ->take(-4)
                        ->implode(' | ');
                    $excerpt = $errorLines ?: $lastLine;

                    return ($meta['title'] ?? $meta['task_id'] ?? 'Task run').': '.$excerpt;
                })
                ->take(20)
                ->all()
            : [];
    }

    return response()->json([
        'terminalLines' => $terminalLines,
        'activityLogs' => $activityLogs,
        'lastLogRefresh' => now()->toDateTimeString(),
        'terminalLogPath' => $terminalLogPath,
    ]);
});

Route::get('/api/projects/{projectUid}/git-status', function (Request $request, string $projectUid) {
    abort_unless($request->user(), 401);

    $data = $request->validate([
        'project_slug' => ['required', 'string', 'regex:/^[a-z0-9-]+$/', 'max:100'],
    ]);

    $projectRoot = agent_project_directory($projectUid, $data['project_slug']);

    return response()->json([
        'gitStatus' => agent_git_status_payload($projectRoot),
    ]);
});

Route::post('/api/projects/{projectUid}/git-commit', function (Request $request, string $projectUid) {
    abort_unless($request->user(), 401);

    $data = $request->validate([
        'project_slug' => ['required', 'string', 'regex:/^[a-z0-9-]+$/', 'max:100'],
        'message' => ['required', 'string', 'min:3', 'max:180'],
    ]);

    $projectRoot = agent_project_directory($projectUid, $data['project_slug']);
    $status = agent_git_status_payload($projectRoot);
    if (! $status['isGitRepo']) {
        return response()->json(['message' => 'Project is not a git repository.'], 422);
    }

    if (($status['dirtyFiles'] ?? 0) < 1) {
        return response()->json(['message' => 'No git changes to commit.'], 422);
    }

    $terminalDirectory = "{$projectRoot}/.agent/terminal";
    $terminalLogPath = "{$terminalDirectory}/terminal.log";
    File::ensureDirectoryExists($terminalDirectory, 0755, true);

    $safeMessage = trim($data['message']);
    File::append($terminalLogPath, "\n$ git add -A\n$ git commit -m ".escapeshellarg($safeMessage)."\n");

    $add = Process::timeout(60)
        ->path($projectRoot)
        ->run(['git', 'add', '-A', '--', '.', ':(exclude).agent/terminal']);

    if (! $add->successful()) {
        $details = trim($add->errorOutput() ?: $add->output()) ?: 'git add failed.';
        File::append($terminalLogPath, $details."\n[exit {$add->exitCode()}] ".now()->toDateTimeString()."\n");

        return response()->json([
            'message' => 'Unable to stage git changes.',
            'details' => $details,
        ], 422);
    }

    $commit = Process::timeout(60)
        ->path($projectRoot)
        ->run(['git', 'commit', '-m', $safeMessage]);
    $output = trim($commit->output());
    $errorOutput = trim($commit->errorOutput());
    $details = trim($output."\n".$errorOutput);

    if ($details !== '') {
        File::append($terminalLogPath, $details."\n");
    }
    File::append($terminalLogPath, "[exit {$commit->exitCode()}] ".now()->toDateTimeString()."\n");

    if (! $commit->successful()) {
        return response()->json([
            'message' => 'Unable to commit git changes.',
            'details' => $details ?: 'git commit failed.',
        ], 422);
    }

    $terminalLines = collect(explode("\n", File::get($terminalLogPath)))
        ->filter(fn ($line) => trim($line) !== '')
        ->take(-240)
        ->values()
        ->all();

    return response()->json([
        'message' => 'Git commit created.',
        'gitStatus' => agent_git_status_payload($projectRoot),
        'terminalLines' => $terminalLines,
        'lastLogRefresh' => now()->toDateTimeString(),
    ]);
});

Route::post('/api/projects/tmux-logs-clear', function (Request $request) {
    abort_unless($request->user(), 401);

    $data = $request->validate([
        'project_slug' => ['required', 'string', 'regex:/^[a-z0-9-]+$/', 'max:100'],
    ]);

    $projectRoot = base_path("agent_projects/{$data['project_slug']}");
    if (! File::isDirectory($projectRoot)) {
        return response()->json(['message' => 'Project directory was not found.'], 404);
    }

    $terminalDirectory = "{$projectRoot}/.agent/terminal";
    $clearPath = "{$terminalDirectory}/tmux_activity_cleared_at";
    File::ensureDirectoryExists($terminalDirectory, 0755, true);

    $clearedAt = now()->toDateTimeString();
    $line = "tmux logs cleared at {$clearedAt}";
    File::put($clearPath, $clearedAt);

    return response()->json([
        'message' => 'tmux logs cleared.',
        'activityLogs' => [$line],
        'lastLogRefresh' => $clearedAt,
        'clearPath' => $clearPath,
    ]);
});

Route::post('/api/projects/terminal-clear', function (Request $request) {
    abort_unless($request->user(), 401);

    $data = $request->validate([
        'project_slug' => ['required', 'string', 'regex:/^[a-z0-9-]+$/', 'max:100'],
    ]);

    $projectRoot = base_path("agent_projects/{$data['project_slug']}");
    if (! File::isDirectory($projectRoot)) {
        return response()->json(['message' => 'Project directory was not found.'], 404);
    }

    $terminalDirectory = "{$projectRoot}/.agent/terminal";
    $terminalLogPath = "{$terminalDirectory}/terminal.log";
    File::ensureDirectoryExists($terminalDirectory, 0755, true);

    $line = 'Terminal output cleared at '.now()->toDateTimeString();
    File::put($terminalLogPath, $line."\n");

    return response()->json([
        'message' => 'Terminal output cleared.',
        'terminalLines' => [$line],
        'activityLogs' => [$line],
        'lastLogRefresh' => now()->toDateTimeString(),
        'terminalLogPath' => $terminalLogPath,
    ]);
});

Route::get('/{any?}', fn () => view('app'))->where('any', '.*');
