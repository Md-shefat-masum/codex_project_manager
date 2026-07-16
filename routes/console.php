<?php

use App\Support\AgentProjectResync;
use Illuminate\Foundation\Inspiring;
use Illuminate\Support\Facades\Artisan;
use Illuminate\Support\Facades\Schedule;

Artisan::command('inspire', function () {
    $this->comment(Inspiring::quote());
})->purpose('Display an inspiring quote');

Artisan::command('agent:resync-projects', function () {
    $resync = app(AgentProjectResync::class);
    $results = $resync->runDueProjects();

    if (count($results) === 0) {
        $this->info('No project resync checks were due.');

        return 0;
    }

    foreach ($results as $result) {
        $this->line(($result['status'] ?? 'checked').': '.($result['message'] ?? 'Project checked.'));
    }

    return 0;
})->purpose('Check enabled agent projects for queued tasks and Git resync work');

Schedule::command('agent:resync-projects')->everyMinute()->withoutOverlapping();
