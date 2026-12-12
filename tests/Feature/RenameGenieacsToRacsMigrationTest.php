<?php

namespace Tests\Feature;

use App\Models\Asset;
use App\Services\Settings\SettingService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;
use Tests\TestCase;

class RenameGenieacsToRacsMigrationTest extends TestCase
{
    use RefreshDatabase;

    public function test_existing_device_ids_and_encrypted_settings_survive_the_rename(): void
    {
        $migration = require database_path('migrations/2026_12_13_014149_rename_genieacs_to_racs.php');
        $migration->down();

        $asset = Asset::factory()->create();
        DB::table('assets')->where('id', $asset->id)->update(['genieacs_device_id' => 'ABC-ONT-1']);
        app(SettingService::class)->set('genieacs', 'password', 'rahasia', encrypted: true);

        $migration->up();

        $this->assertSame('ABC-ONT-1', $asset->fresh()->racs_device_id);
        $this->assertSame('rahasia', app(SettingService::class)->get('racs', 'password'));
        $this->assertTrue(Schema::hasIndex('assets', 'assets_racs_device_id_unique'));
    }
}
