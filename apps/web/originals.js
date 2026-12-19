// Shared by the browser library and the server-side link previews.
const root='https://github.com/comountainclimber/quartz/blob/main/homebrew/'
const pulse={
  genre:'Arcade',franchise:'Pulse',
  controls:'Press A or Start to launch or retry. Tap left or right once per lane.',
  historySource:root+'Pulse.md',sources:[root+'pulse.py']
}
export const originals=[
  {
    filename:'Orbit.nes',system:'NES',title:'Orbit',slug:'orbit',genre:'Arcade',
    pitch:'Collect stars in a meteor storm.',
    description:'Fly through a field of red meteors to collect gold stars. The field speeds up at four stars and again at ten. Can you reach 99 on a single flight?',
    controls:'Press A or Start to launch or retry. Steer with the D-pad or arrow keys.',
    history:'Orbit was built to test Quartz’s NES emulator. Its Python builder packs the ship, ringed planet, music and game code into a single NROM cartridge. The best score lasts until reset.',
    historySource:root+'README.md',sources:[root+'orbit.py']
  },{
    ...pulse,filename:'Pulse.gb',system:'GB',title:'Pulse',slug:'pulse',
    pitch:'Three lanes. One safe diamond.',
    description:'Catch the falling diamond and dodge the spikes in the other two lanes. Start in the middle, move right, then cut all the way back to the left.',
    history:'The original monochrome Pulse fits into 32 KiB. A repeating sequence of 32 waves gives the game its rhythm. The ship moves one lane per tap, so changing sides takes two presses.'
  },{
    ...pulse,filename:'Pulse.gbc',system:'GBC',title:'Pulse Color',slug:'pulse-color',
    pitch:'Chase gold and dodge red spikes.',
    description:'Guide a blue ship through three lanes of falling gold diamonds and red spikes. The pace jumps at four points and again at ten.',
    history:'Pulse Color shares its 32-wave pattern with the monochrome edition. The same builder programs separate Game Boy Color palettes for the ship, diamonds and spikes.'
  }
].map(game=>({
  ...game,source:'demo',developer:'Quartz',publisher:'Quartz',year:2026,players:'1',
  tags:['Quartz Originals','Homebrew'],license:'CC0 1.0 · Cartridge and source code',
  imageSource:'./art/originals/'+game.slug+'.png',
  screenSource:'./art/originals/'+game.slug+'-screen.png'
}))
