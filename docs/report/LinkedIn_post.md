# LinkedIn post (draft, edit before posting)

I spent the last few weeks designing a 2 tonne/day green hydrogen module for an alumina calciner, from first principles, in Python.

The question: can steam-fed solid oxide electrolysis (SOEC), using refinery steam and renewable power, supply hydrogen to a gas suspension calciner, and when does it beat PEM or alkaline?

What the conceptual model says:

- SOEC needs the least electricity: about 42 kWh per kg plus 7 kWh of heat, against 53 for alkaline and 58 for PEM. Refinery steam only covers the heat below about 150 C.
- At today's DOE status capex it is still the most expensive: 705 INR/kg against 369 for alkaline. It wins only below roughly 500 USD/kW.
- Carbon compliance depends on the steam, not the electrolyser: a gas-boiler steam supply gives 1.6 kgCO2e/kg (inside India's 2 kg limit); HFO or coal steam fails even with 100 % renewable power.
- Safety found a real design flaw: my compressor suction was below atmospheric pressure, which invites air ingress. Caught in the HAZOP, logged, open.

How it was built: nine modules (basis of design, cell model, balances, sizing, economics, sensitivity, hourly renewable dispatch, carbon and safety, package and audit), 139 tests, every parameter tagged as confirmed, literature, assumption or open, with a source.

Limits, stated plainly: it is a conceptual design on public data. The renewable profile is synthetic until I swap in real data, costs are not vendor quotes, and the HAZOP is a one-engineer first pass.

Code, report and the decision log are on GitHub: github.com/aryanbhadoriya0001/soec-h2-calciner

I would value feedback from electrolyser and refinery engineers, especially on the SOEC steam integration.

#GreenHydrogen #Electrolysis #ProcessEngineering #Alumina #SOEC #Decarbonisation
