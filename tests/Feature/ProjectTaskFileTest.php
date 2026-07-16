<?php

namespace Tests\Feature;

use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\File;
use Illuminate\Support\Facades\Process;
use Tests\TestCase;

class ProjectTaskFileTest extends TestCase
{
    use RefreshDatabase;

    protected function tearDown(): void
    {
        File::deleteDirectory(base_path('agent_projects/unit-project'));
        File::deleteDirectory(storage_path('app/codex-project-keys/prj-test-create'));
        File::deleteDirectory(storage_path('app/codex-project-keys/prj-test-delete'));
        File::deleteDirectory(storage_path('app/codex-chat'));

        parent::tearDown();
    }

    public function test_authenticated_user_can_save_task_markdown_file(): void
    {
        $user = User::factory()->create();

        $response = $this
            ->actingAs($user)
            ->postJson('/api/projects/task-file', [
                'project_uid' => 'prj-test-001',
                'project_slug' => 'unit-project',
                'task_id' => 'task-001',
                'title' => 'Create task markdown',
                'markdown' => "# Create task markdown\n\n## Scope\n- Save this file.\n",
                'model' => 'gpt-5.6-sol',
                'reasoning' => 'high',
                'conversation' => [
                    ['role' => 'user', 'content' => 'Create task markdown'],
                ],
            ]);

        $response
            ->assertOk()
            ->assertJsonPath('projectRoot', base_path('agent_projects/unit-project'))
            ->assertJsonPath('taskId', '001-create-task-markdown')
            ->assertJsonPath('sequence', 1);

        $taskPath = $response->json('taskPath');
        $conversationPath = $response->json('conversationPath');

        $this->assertFileExists($taskPath);
        $this->assertFileExists($conversationPath);
        $this->assertStringContainsString('# Create task markdown', File::get($taskPath));
        $this->assertStringContainsString('Create task markdown', File::get($conversationPath));
        $this->assertSame('gpt-5.6-sol', $response->json('model'));
        $this->assertSame('high', $response->json('reasoning'));
        $this->assertStringContainsString('--model', $response->json('runnerCommand'));
        $this->assertStringContainsString('gpt-5.6-sol', $response->json('runnerCommand'));
        $this->assertStringContainsString('model_reasoning_effort', $response->json('runnerCommand'));

        $second = $this
            ->actingAs($user)
            ->postJson('/api/projects/task-file', [
                'project_uid' => 'prj-test-001',
                'project_slug' => 'unit-project',
                'task_id' => 'client-generated-task',
                'title' => 'Review saved task',
                'markdown' => "# Review saved task\n",
                'model' => 'gpt-5.5',
                'reasoning' => 'medium',
            ]);

        $second
            ->assertOk()
            ->assertJsonPath('taskId', '002-review-saved-task')
            ->assertJsonPath('sequence', 2);
    }

    public function test_authenticated_user_can_list_agent_projects_from_backend_directory(): void
    {
        $user = User::factory()->create();
        $projectRoot = base_path('agent_projects/unit-project');

        File::ensureDirectoryExists($projectRoot);
        Process::path($projectRoot)->run(['git', 'init']);
        Process::path($projectRoot)->run([
            'git',
            'remote',
            'add',
            'origin',
            'git@github.com:test/unit-project.git',
        ]);
        Process::path($projectRoot)->run(['git', 'config', 'user.name', 'Codex Agent']);
        Process::path($projectRoot)->run(['git', 'config', 'user.email', 'codex@example.com']);
        File::ensureDirectoryExists("{$projectRoot}/.agent/tasks");
        File::ensureDirectoryExists("{$projectRoot}/.agent/runs");
        File::put("{$projectRoot}/.agent/tasks/task-done.md", '# Finished task');
        File::put("{$projectRoot}/.agent/tasks/task-done.conversation.json", json_encode([
            'task_id' => 'task-done',
            'title' => 'Finished task',
            'model' => 'gpt-5.5',
            'reasoning' => 'xhigh',
        ]));
        File::put(
            "{$projectRoot}/.agent/runs/task-done.log",
            "Queued runner\n=== Codex task run finished with status 0 at Thu Jul 16 04:20:53 +06 2026 ===\n",
        );
        File::put("{$projectRoot}/.agent/runs/task-done.json", json_encode([
            'task_id' => 'task-done',
            'title' => 'Finished task',
            'status' => 'Running',
            'log_path' => "{$projectRoot}/.agent/runs/task-done.log",
        ]));

        $response = $this
            ->actingAs($user)
            ->getJson('/api/projects');

        $response->assertOk();

        $project = collect($response->json('projects'))
            ->firstWhere('directoryPath', $projectRoot);

        $this->assertNotNull($project);
        $this->assertSame('Unit Project', $project['name']);
        $this->assertSame('git@github.com:test/unit-project.git', $project['githubSshUrl']);
        $this->assertSame('Codex Agent', $project['gitUserName']);
        $this->assertSame('codex@example.com', $project['gitUserEmail']);
        $this->assertSame('Idle', $project['status']);
        $this->assertSame('Completed', $project['tasks'][0]['status']);
        $this->assertSame(1, $project['totalTasks']);
        $this->assertSame(1, $project['completedTasks']);
        $this->assertSame(100, $project['progress']);
        $this->assertSame(1, $project['tasks'][0]['sequence']);
        $this->assertSame('gpt-5.5', $project['tasks'][0]['model']);
        $this->assertSame('xhigh', $project['tasks'][0]['reasoning']);
        $this->assertArrayNotHasKey('markdownPlan', $project['tasks'][0]);
        $this->assertArrayNotHasKey('logExcerpt', $project['tasks'][0]);
        $this->assertSame(
            'Completed',
            json_decode(File::get("{$projectRoot}/.agent/runs/task-done.json"), true)['status'],
        );

        $detail = $this
            ->actingAs($user)
            ->getJson('/api/projects/prj-test-create/tasks/task-done?project_slug=unit-project');

        $detail
            ->assertOk()
            ->assertJsonPath('task.sequence', 1)
            ->assertJsonPath('task.markdownPlan', '# Finished task')
            ->assertJsonPath('task.logExcerpt', 'Queued runner
=== Codex task run finished with status 0 at Thu Jul 16 04:20:53 +06 2026 ===');
    }

    public function test_authenticated_user_can_generate_task_markdown_from_codex_chat(): void
    {
        $user = User::factory()->create();
        $projectRoot = base_path('agent_projects/unit-project');

        File::ensureDirectoryExists($projectRoot);
        Process::fake([
            '*command -v codex*' => Process::result(output: '/usr/local/bin/codex', exitCode: 0),
            '*codex exec*' => Process::result(output: "# Demo task\n\n## Scope\n- Create a demo file.", exitCode: 0),
        ]);

        $response = $this
            ->actingAs($user)
            ->postJson('/api/projects/task-chat', [
                'project_uid' => 'prj-test-001',
                'project_slug' => 'unit-project',
                'message' => 'Write a demo task.',
                'markdown' => '',
                'conversation' => [],
                'model' => 'gpt-5.6-sol',
                'reasoning' => 'high',
            ]);

        $response
            ->assertOk()
            ->assertJsonPath('model', 'gpt-5.6-sol')
            ->assertJsonPath('reasoning', 'high')
            ->assertJsonPath('markdown', "# Demo task\n\n## Scope\n- Create a demo file.");

        $this->assertStringContainsString('--model', $response->json('command'));
        $this->assertStringContainsString('gpt-5.6-sol', $response->json('command'));
        $this->assertStringContainsString('model_reasoning_effort', $response->json('command'));
    }

    public function test_authenticated_user_can_read_codex_usage_from_app_server(): void
    {
        $user = User::factory()->create();
        $rateLimitResponse = json_encode([
            'id' => 3,
            'result' => [
                'rateLimits' => [
                    'limitId' => 'codex',
                    'primary' => [
                        'usedPercent' => 11,
                        'windowDurationMins' => 10080,
                        'resetsAt' => 1784701253,
                    ],
                    'planType' => 'prolite',
                    'rateLimitReachedType' => null,
                ],
                'rateLimitResetCredits' => [
                    'availableCount' => 3,
                    'credits' => [],
                ],
            ],
        ]);
        $usageResponse = json_encode([
            'id' => 2,
            'result' => [
                'summary' => [
                    'lifetimeTokens' => 12345,
                ],
                'dailyUsageBuckets' => [
                    ['startDate' => '2026-07-15', 'tokens' => 4000],
                ],
            ],
        ]);

        Process::fake([
            '*command -v codex*' => Process::result(output: '/usr/local/bin/codex', exitCode: 0),
            '*codex --version*' => Process::result(output: 'codex-cli 0.144.2', exitCode: 0),
            '*codex login status*' => Process::result(output: 'Logged in using ChatGPT', exitCode: 0),
            '*codex app-server --stdio*' => Process::result(output: "{$usageResponse}\n{$rateLimitResponse}\n", exitCode: 0),
        ]);

        $response = $this
            ->actingAs($user)
            ->getJson('/api/codex/status');

        $response
            ->assertOk()
            ->assertJsonPath('installed', true)
            ->assertJsonPath('authenticated', true)
            ->assertJsonPath('usage.weeklyRemainingPercent', 89)
            ->assertJsonPath('usage.usedPercent', 11)
            ->assertJsonPath('usage.resetCreditsAvailable', 3)
            ->assertJsonPath('usage.tokenSummary.lifetimeTokens', 12345);
    }

    public function test_authenticated_user_can_run_terminal_command_inside_project_directory(): void
    {
        $user = User::factory()->create();
        $projectRoot = base_path('agent_projects/unit-project');

        File::ensureDirectoryExists($projectRoot);

        $response = $this
            ->actingAs($user)
            ->postJson('/api/projects/terminal-command', [
                'project_slug' => 'unit-project',
                'command' => 'pwd',
            ]);

        $response
            ->assertOk()
            ->assertJsonPath('successful', true);

        $this->assertStringContainsString($projectRoot, $response->json('output'));
        $this->assertFileExists($response->json('logPath'));
    }

    public function test_authenticated_user_can_clear_project_terminal_output(): void
    {
        $user = User::factory()->create();
        $projectRoot = base_path('agent_projects/unit-project');
        $terminalDirectory = "{$projectRoot}/.agent/terminal";

        File::ensureDirectoryExists($terminalDirectory);
        File::put("{$terminalDirectory}/terminal.log", "old output\nmore old output\n");

        $response = $this
            ->actingAs($user)
            ->postJson('/api/projects/terminal-clear', [
                'project_slug' => 'unit-project',
            ]);

        $response
            ->assertOk()
            ->assertJsonPath('message', 'Terminal output cleared.');

        $this->assertCount(1, $response->json('terminalLines'));
        $this->assertStringContainsString(
            'Terminal output cleared at',
            File::get("{$terminalDirectory}/terminal.log"),
        );
        $this->assertStringNotContainsString('old output', File::get("{$terminalDirectory}/terminal.log"));
    }

    public function test_authenticated_user_can_delete_task_files_and_run_metadata(): void
    {
        $user = User::factory()->create();
        $projectRoot = base_path('agent_projects/unit-project');
        $taskDirectory = "{$projectRoot}/.agent/tasks";
        $runDirectory = "{$projectRoot}/.agent/runs";

        File::ensureDirectoryExists($taskDirectory);
        File::ensureDirectoryExists($runDirectory);
        File::put("{$taskDirectory}/001-old-task.md", '# Old task');
        File::put("{$taskDirectory}/001-old-task.conversation.json", '{}');
        File::put("{$runDirectory}/001-old-task.json", '{}');
        File::put("{$runDirectory}/001-old-task.log", 'done');
        File::put("{$runDirectory}/001-old-task.sh", '#!/usr/bin/env bash');

        $response = $this
            ->actingAs($user)
            ->deleteJson('/api/projects/prj-test-delete-task/tasks/001-old-task', [
                'project_slug' => 'unit-project',
            ]);

        $response
            ->assertOk()
            ->assertJsonPath('message', 'Task deleted.')
            ->assertJsonPath('taskId', '001-old-task');

        $this->assertFileDoesNotExist("{$taskDirectory}/001-old-task.md");
        $this->assertFileDoesNotExist("{$taskDirectory}/001-old-task.conversation.json");
        $this->assertFileDoesNotExist("{$runDirectory}/001-old-task.json");
        $this->assertFileDoesNotExist("{$runDirectory}/001-old-task.log");
        $this->assertFileDoesNotExist("{$runDirectory}/001-old-task.sh");
    }

    public function test_authenticated_user_can_clear_tmux_activity_panel(): void
    {
        $user = User::factory()->create();
        $projectRoot = base_path('agent_projects/unit-project');
        $runDirectory = "{$projectRoot}/.agent/runs";
        $terminalDirectory = "{$projectRoot}/.agent/terminal";

        File::ensureDirectoryExists($runDirectory);
        File::ensureDirectoryExists($terminalDirectory);
        File::put("{$runDirectory}/task-one.log", "Task started\nTask finished\n");
        File::put("{$runDirectory}/task-one.json", json_encode([
            'task_id' => 'task-one',
            'title' => 'Old task',
            'log_path' => "{$runDirectory}/task-one.log",
        ]));

        $before = $this
            ->actingAs($user)
            ->getJson('/api/projects/terminal-log?project_slug=unit-project&include_activity=1');

        $before
            ->assertOk()
            ->assertJsonFragment(['Old task: Task finished']);

        $clear = $this
            ->actingAs($user)
            ->postJson('/api/projects/tmux-logs-clear', [
                'project_slug' => 'unit-project',
            ]);

        $clear
            ->assertOk()
            ->assertJsonPath('message', 'tmux logs cleared.');

        $after = $this
            ->actingAs($user)
            ->getJson('/api/projects/terminal-log?project_slug=unit-project&include_activity=1');

        $after->assertOk();
        $this->assertNotContains('Old task: Task finished', $after->json('activityLogs'));
        $this->assertFileExists("{$terminalDirectory}/tmux_activity_cleared_at");
    }

    public function test_authenticated_user_can_read_and_commit_project_git_status(): void
    {
        $user = User::factory()->create();
        $projectRoot = base_path('agent_projects/unit-project');

        File::ensureDirectoryExists($projectRoot);
        Process::path($projectRoot)->run(['git', 'init']);
        Process::path($projectRoot)->run(['git', 'config', 'user.name', 'Codex Agent']);
        Process::path($projectRoot)->run(['git', 'config', 'user.email', 'codex@example.com']);
        File::put("{$projectRoot}/README.md", "# Unit project\n");
        Process::path($projectRoot)->run(['git', 'add', 'README.md']);
        Process::path($projectRoot)->run(['git', 'commit', '-m', 'Initial commit']);
        File::put("{$projectRoot}/feature.txt", "new work\n");

        $status = $this
            ->actingAs($user)
            ->getJson('/api/projects/prj-test-git/git-status?project_slug=unit-project');

        $status
            ->assertOk()
            ->assertJsonPath('gitStatus.isGitRepo', true)
            ->assertJsonPath('gitStatus.dirtyFiles', 1)
            ->assertJsonPath('gitStatus.untrackedFiles', 1);

        $commit = $this
            ->actingAs($user)
            ->postJson('/api/projects/prj-test-git/git-commit', [
                'project_slug' => 'unit-project',
                'message' => 'Save feature file',
            ]);

        $commit
            ->assertOk()
            ->assertJsonPath('message', 'Git commit created.')
            ->assertJsonPath('gitStatus.dirtyFiles', 0)
            ->assertJsonPath('gitStatus.commitCount', 2);

        $this->assertStringContainsString(
            'Save feature file',
            Process::path($projectRoot)->run(['git', 'log', '-1', '--pretty=%s'])->output(),
        );
    }

    public function test_authenticated_user_can_browse_edit_and_create_project_files(): void
    {
        $user = User::factory()->create();
        $projectRoot = base_path('agent_projects/unit-project');

        File::ensureDirectoryExists("{$projectRoot}/src");
        File::ensureDirectoryExists("{$projectRoot}/.agent");
        File::ensureDirectoryExists("{$projectRoot}/node_modules/hidden-package");
        File::put("{$projectRoot}/index.html", "<h1>Hello</h1>\n");
        File::put("{$projectRoot}/.env.example", "APP_NAME=Test\n");
        File::put("{$projectRoot}/src/app.js", "console.log('old');\n");
        File::put("{$projectRoot}/.agent/project.json", '{}');
        File::put("{$projectRoot}/node_modules/hidden-package/index.js", 'hidden');

        $tree = $this
            ->actingAs($user)
            ->getJson('/api/projects/prj-test-files/files/tree?project_slug=unit-project');

        $tree
            ->assertOk()
            ->assertJsonFragment(['name' => '.agent', 'type' => 'directory'])
            ->assertJsonFragment(['name' => '.env.example', 'type' => 'file'])
            ->assertJsonFragment(['name' => 'index.html', 'type' => 'file'])
            ->assertJsonFragment(['name' => 'node_modules', 'type' => 'directory'])
            ->assertJsonFragment(['name' => 'src', 'type' => 'directory']);

        $nodeModules = $this
            ->actingAs($user)
            ->getJson('/api/projects/prj-test-files/files/tree?project_slug=unit-project&path=node_modules');

        $nodeModules
            ->assertOk()
            ->assertJsonFragment(['name' => 'hidden-package', 'type' => 'directory']);

        $read = $this
            ->actingAs($user)
            ->getJson('/api/projects/prj-test-files/files/read?project_slug=unit-project&path=src/app.js');

        $read
            ->assertOk()
            ->assertJsonPath('file.path', 'src/app.js')
            ->assertJsonPath('file.content', "console.log('old');\n");

        $save = $this
            ->actingAs($user)
            ->postJson('/api/projects/prj-test-files/files/save', [
                'project_slug' => 'unit-project',
                'path' => 'src/app.js',
                'content' => "console.log('new');\n",
            ]);

        $save
            ->assertOk()
            ->assertJsonPath('file.content', "console.log('new');\n");

        $this->assertSame("console.log('new');\n", File::get("{$projectRoot}/src/app.js"));

        $create = $this
            ->actingAs($user)
            ->postJson('/api/projects/prj-test-files/files/create', [
                'project_slug' => 'unit-project',
                'path' => 'src/new-file.css',
                'content' => '',
            ]);

        $create
            ->assertCreated()
            ->assertJsonPath('file.path', 'src/new-file.css');

        $this->assertFileExists("{$projectRoot}/src/new-file.css");

        $duplicate = $this
            ->actingAs($user)
            ->postJson('/api/projects/prj-test-files/files/duplicate', [
                'project_slug' => 'unit-project',
                'from_path' => 'index.html',
                'to_path' => 'index.copy.html',
            ]);

        $duplicate
            ->assertCreated()
            ->assertJsonPath('file.path', 'index.copy.html')
            ->assertJsonPath('file.content', "<h1>Hello</h1>\n");

        $this->assertFileExists("{$projectRoot}/index.copy.html");

        $rename = $this
            ->actingAs($user)
            ->postJson('/api/projects/prj-test-files/files/rename', [
                'project_slug' => 'unit-project',
                'from_path' => 'index.copy.html',
                'to_path' => 'src/index.backup.html',
            ]);

        $rename
            ->assertOk()
            ->assertJsonPath('file.path', 'src/index.backup.html')
            ->assertJsonPath('file.content', "<h1>Hello</h1>\n");

        $this->assertFileDoesNotExist("{$projectRoot}/index.copy.html");
        $this->assertFileExists("{$projectRoot}/src/index.backup.html");

        $blocked = $this
            ->actingAs($user)
            ->getJson('/api/projects/prj-test-files/files/read?project_slug=unit-project&path=../.env');

        $blocked->assertStatus(422);
    }

    public function test_authenticated_user_can_create_project_from_existing_git_workspace(): void
    {
        $user = User::factory()->create();
        $projectRoot = base_path('agent_projects/unit-project');
        $keyRoot = storage_path('app/codex-project-keys/prj-test-create');

        File::ensureDirectoryExists($projectRoot);
        File::ensureDirectoryExists($keyRoot);
        File::put("{$keyRoot}/deploy_key", 'test-private-key');
        Process::path($projectRoot)->run(['git', 'init']);

        $response = $this
            ->actingAs($user)
            ->postJson('/api/projects', [
                'project_uid' => 'prj-test-create',
                'project_slug' => 'unit-project',
                'name' => 'Unit Project',
                'description' => 'Created by test.',
                'github_ssh_url' => 'git@github.com:test/unit-project.git',
                'base_branch' => 'main',
                'agent_branch' => 'codex/unit-project',
                'git_user_name' => 'Codex Agent',
                'git_user_email' => 'codex@example.com',
            ]);

        $response
            ->assertOk()
            ->assertJsonPath('project.id', 'prj-test-create')
            ->assertJsonPath('project.slug', 'unit-project')
            ->assertJsonPath('project.directoryPath', $projectRoot);

        $this->assertFileExists("{$projectRoot}/.agent/project.json");
        $this->assertSame(
            'Codex Agent',
            trim(Process::path($projectRoot)->run(['git', 'config', '--get', 'user.name'])->output()),
        );
    }

    public function test_authenticated_user_can_update_project_git_connection(): void
    {
        $user = User::factory()->create();
        $projectRoot = base_path('agent_projects/unit-project');

        File::ensureDirectoryExists($projectRoot);
        Process::path($projectRoot)->run(['git', 'init']);
        Process::path($projectRoot)->run([
            'git',
            'remote',
            'add',
            'origin',
            'git@github.com:test/old-project.git',
        ]);

        $response = $this
            ->actingAs($user)
            ->patchJson('/api/projects/prj-test-create/connection', [
                'project_slug' => 'unit-project',
                'github_ssh_url' => 'git@github.com:test/new-project.git',
                'git_user_name' => 'Updated Agent',
                'git_user_email' => 'updated@example.com',
            ]);

        $response
            ->assertOk()
            ->assertJsonPath('project.githubSshUrl', 'git@github.com:test/new-project.git')
            ->assertJsonPath('project.gitUserName', 'Updated Agent')
            ->assertJsonPath('project.gitUserEmail', 'updated@example.com');

        $this->assertSame(
            'git@github.com:test/new-project.git',
            trim(Process::path($projectRoot)->run(['git', 'remote', 'get-url', 'origin'])->output()),
        );
        $this->assertSame(
            'Updated Agent',
            trim(Process::path($projectRoot)->run(['git', 'config', '--get', 'user.name'])->output()),
        );
        $this->assertFileExists("{$projectRoot}/.agent/project.json");
    }

    public function test_authenticated_user_can_control_project_resync_scheduler(): void
    {
        $user = User::factory()->create();
        $projectRoot = base_path('agent_projects/unit-project');

        File::ensureDirectoryExists("{$projectRoot}/.agent");

        $status = $this
            ->actingAs($user)
            ->getJson('/api/projects/prj-test-create/resync?project_slug=unit-project');

        $status
            ->assertOk()
            ->assertJsonPath('resync.enabled', true)
            ->assertJsonPath('resync.interval_seconds', 120);

        $paused = $this
            ->actingAs($user)
            ->postJson('/api/projects/prj-test-create/resync/toggle', [
                'project_slug' => 'unit-project',
                'enabled' => false,
            ]);

        $paused
            ->assertOk()
            ->assertJsonPath('resync.enabled', false)
            ->assertJsonPath('resync.status', 'paused');

        $checked = $this
            ->actingAs($user)
            ->postJson('/api/projects/prj-test-create/resync/check', [
                'project_slug' => 'unit-project',
            ]);

        $checked
            ->assertOk()
            ->assertJsonPath('resync.status', 'idle');

        $this->assertFileExists("{$projectRoot}/.agent/resync.json");
    }

    public function test_completed_task_cannot_be_run_directly(): void
    {
        $user = User::factory()->create();
        $projectRoot = base_path('agent_projects/unit-project');

        File::ensureDirectoryExists("{$projectRoot}/.agent/tasks");
        File::ensureDirectoryExists("{$projectRoot}/.agent/runs");
        File::put("{$projectRoot}/.agent/tasks/task-complete.md", '# Completed task');
        File::put(
            "{$projectRoot}/.agent/runs/task-complete.log",
            "=== Codex task run finished with status 0 at Thu Jul 16 04:20:53 +06 2026 ===\n",
        );

        $response = $this
            ->actingAs($user)
            ->postJson('/api/projects/run-task', [
                'project_uid' => 'prj-test-create',
                'project_slug' => 'unit-project',
                'task_id' => 'task-complete',
                'title' => 'Completed task',
            ]);

        $response
            ->assertStatus(422)
            ->assertJsonPath(
                'message',
                'Completed tasks cannot be run directly. Use Retask to create a new queued task.',
            );
    }

    public function test_new_task_cannot_start_while_another_task_is_running(): void
    {
        $user = User::factory()->create();
        $projectRoot = base_path('agent_projects/unit-project');

        File::ensureDirectoryExists("{$projectRoot}/.agent/tasks");
        File::ensureDirectoryExists("{$projectRoot}/.agent/runs");
        File::put("{$projectRoot}/.agent/tasks/running-task.md", '# Running task');
        File::put("{$projectRoot}/.agent/tasks/next-task.md", '# Next task');
        File::put("{$projectRoot}/.agent/runs/running-task.log", "Queued runner\n");
        File::put("{$projectRoot}/.agent/runs/running-task.json", json_encode([
            'task_id' => 'running-task',
            'title' => 'Running task',
            'status' => 'Running',
            'log_path' => "{$projectRoot}/.agent/runs/running-task.log",
        ]));

        $response = $this
            ->actingAs($user)
            ->postJson('/api/projects/run-task', [
                'project_uid' => 'prj-test-create',
                'project_slug' => 'unit-project',
                'task_id' => 'next-task',
                'title' => 'Next task',
            ]);

        $response
            ->assertStatus(422)
            ->assertJsonPath(
                'message',
                'Another task is already running: Running task. Wait for it to finish before starting a new task.',
            );
    }

    public function test_authenticated_user_can_purge_project_directory_and_key_record(): void
    {
        $user = User::factory()->create();
        $projectRoot = base_path('agent_projects/unit-project');
        $keyRoot = storage_path('app/codex-project-keys/prj-test-delete');

        File::ensureDirectoryExists("{$projectRoot}/.agent/tasks");
        File::ensureDirectoryExists($keyRoot);
        File::put("{$projectRoot}/.agent/tasks/task-001.md", '# Delete me');
        File::put("{$keyRoot}/deploy_key.pub", 'ssh-ed25519 test unit-project-prj-test-delete@agent-console');

        $response = $this
            ->actingAs($user)
            ->deleteJson('/api/projects/prj-test-delete', [
                'project_slug' => 'unit-project',
                'project_name' => 'Unit Project',
                'confirmation' => 'Unit Project',
            ]);

        $response
            ->assertOk()
            ->assertJsonPath('message', 'Project purged permanently.')
            ->assertJsonPath('deleted.projectDirectory', true)
            ->assertJsonPath('deleted.keyDirectory', true);

        $this->assertDirectoryDoesNotExist($projectRoot);
        $this->assertDirectoryDoesNotExist($keyRoot);
    }
}
