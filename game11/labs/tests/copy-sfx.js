// Where the first set of sounds came from: copies them from the other games into assets/sfx under this game's names.
// door_unlock and door_open are not here: labs/tests/make-door-sfx.js makes them.
// A file that is already there stays, so sounds replaced by hand are safe.
// node labs/tests/copy-sfx.js [again]      again: overwrite everything
'use strict';
const fs = require('fs');
const path = require('path');
const games = path.join(__dirname, '../../..'), out = path.join(__dirname, '../../assets/sfx');
const FROM = {
  cave_whoosh: '8/car_flies_away_v1', step_stone: '8/cascade_tile_gets_filled_v3',
  amb_drips: '3/click_on_bubble', amb_spores: '3/convert_to_bubbles', amb_lava: '8/tiles_expode_v5', amb_wind: '8/car_flies_away_v2',
  growl_small: '8/engine_roar_enemy_forward_v1', growl_elite: '6/boss_wave_start_large',
  item_pickup: '6/bonus_taken_var1', key_pickup: '3/convert_to_crystal', item_drop: '8/cascade_tile_gets_filled_v2', gear_equip: '6/weapon_dagger', potion: '2/gate_positive', smoke: '6/afterburners_activated', bomb: '2/fight_explosion',
  door_locked: '2/gate_negative',
  card_place: '4/order_change', card_trigger: '6/weapon_plasma', deck_return: '3/token_clone', deck_swap: '8/tiles_echange_places_v2',
  dice_roll: '6/collision_asteroid', dice_place: '4/tile_stop', dice_reroll: '3/coin_flip_result', coin_toss: '3/coin_flip_start',
  battle_start: '6/boss_wave_start_small', monster_attack: '6/weapon_fury', hit_light: '6/collision_var1', hit_heavy: '8/two_cars_crash_v2',
  block_gain: '6/bonus_taken_var3', block_hit: '6/collision_var3', shield_break: '8/tiles_expode_v1', player_hurt: '6/player_ship_hit', glass_crack: '8/two_cars_crash_v1', monster_death: '6/enemy explosion',
  sting_victory: '6/weapon_new_level_reached', sting_treasure: '8/you_won', sting_defeat: '8/you_lost',
  chest_open: '6/ship_changed', card_reveal: '8/tiles_echange_places_v3', card_legendary: '8/reveal_two_tiles_v2', card_take: '6/bonus_taken_var2', stardust: '3/click_on_crystal',
  ui_tap: '6/ui_click', ui_error: '6/weapon_level_down', map_open: '2/button_click', hint_show: '8/cascade_tile_gets_filled_v1',
};
let n = 0;
for (const name in FROM) {
  const [game, file] = FROM[name].split('/'), to = path.join(out, name + '.mp3');
  if (fs.existsSync(to) && process.argv[2] !== 'again') continue;
  fs.copyFileSync(path.join(games, 'game' + game, 'assets/sfx', file + '.mp3'), to); n++;
}
console.log(n + ' copied, ' + Object.keys(FROM).length + ' in the list');
