# The King of Elevators

A pixel-art elevator-management game about keeping a 30-floor tower running through a 36-shift campaign. Coordinate your crew, balance elevator maintenance with tenant happiness, respond to emergencies, and survive the building's increasingly strange night shifts.

## Play

Open `index.html` in a modern browser. The game uses classic browser scripts and needs no build step or dependencies.

- Select a crew member in the roster or directly in the building, then click a destination to see available actions.
- Use incident cards to dispatch the right specialist or call emergency services.
- Pan the building by dragging, zoom with the mouse wheel or the zoom buttons, and choose 1×, 2×, or 3× simulation speed.
- Pause with the button or Space. Finish a shift to review its summary and start the next one.
- Use **Save** to download a JSON save file and **Load** to restore it. Loading replaces the current game and starts paused; keep your save file to play again later.
- Each completed shift awards a cash bonus of (shift joy minus shift SHP) divided by two, with a minimum of $0. The bonus is capped at $3,000 on shifts 1–3, $5,000 on shifts 4–9, and $10,000 thereafter; regular trip earnings are not capped.
- Prices for crew, supplies, services, upgrades, elevator models, and spare parts rise by 3% of their original price per shift (105% total increase by shift 36). The hospital contract still discounts emergency services.
- Light injuries need treatment and add 1 SHP every 20 seconds while unattended. Medium injuries need a medic or first aid kit; serious injuries require stabilization and an ambulance before the deadline.
- The manager needs a dispenser item to clean, heal, maintain or repair; each item lasts for one use. A toolbox can maintain a stopped, empty cab for the usual spare-parts cost.
- All staff lose 5 stamina per in-game hour; their roster stamina turns amber at 25% or below. Buy coffee (+35 stamina and a temporary speed boost) or food (+60 stamina) from dispensers, then select the item action to consume it.
- Floor 1 is the staff floor. Exhausted staff stop working and travel to the **REST** door in the lobby. You can also send selected staff to rest at any time using **SEND TO REST** or the door's action menu. Once inside, they are unavailable for four in-game hours; stamina recovers at the same rate as when exhausted, up to 100%. Rest continues across shifts and saved games.
- Rare drunken passengers roam and ride elevators, make messes, shove others, and sometimes start scuffles. Call the police to remove them; janitors can clean up after them.
- On game over, the camera zooms in on the passenger, incident, or elevator that caused it.
- Hire crew, install building upgrades, and toggle elevators in or out of service from the side panels.

## Project layout

- `js/config.js` contains floors, elevators, campaign tuning, and game content.
- `js/sim.js` is the DOM-free, deterministic simulation and player-action API.
- `js/render.js` draws the pixel-art building and its inhabitants.
- `js/app.js` connects the simulation, renderer, controls, and management interface.
