"""
Which price stands for which commodity, and how good a stand-in it is.

grade  A  the global benchmark the Indian price actually follows
       B  same commodity, different grade, place or contract
       C  a stand-in: related, but do not quote it as the commodity's price

A commodity missing from this table has no free price. The engine leaves it out
and says so; it never fills the gap with a guess.

provider  y  Yahoo Finance front-month futures, daily
          f  FRED, monthly (IMF commodity averages, or US producer price indices)

`k` converts the quoted price to the unit an Indian buyer uses.
"""
LB, OZ, GAL = 2.2046226, 31.1034768, 3.7854118

MARKETS = {
    # energy
    "crude":    dict(p="y", s="BZ=F", k=1, u="₹/bbl", g="A", n="ICE Brent"),
    "dubai":    dict(p="y", s="BZ=F", k=1, u="₹/bbl", g="B", n="ICE Brent, standing in for Dubai/Oman"),
    "wti":      dict(p="y", s="CL=F", k=1, u="₹/bbl", g="A", n="NYMEX WTI"),
    "diesel":   dict(p="y", s="HO=F", k=1 / GAL, u="₹/litre", g="B", n="NYMEX ultra-low-sulphur diesel"),
    "jet":      dict(p="y", s="HO=F", k=1 / GAL, u="₹/litre", g="B", n="NYMEX diesel, standing in for jet kerosene"),
    "bunker":   dict(p="y", s="BZ=F", k=1, u="₹/bbl", g="C", n="ICE Brent, standing in for ship fuel"),
    "gasoline": dict(p="y", s="RB=F", k=1 / GAL, u="₹/litre", g="B", n="NYMEX RBOB gasoline"),
    "natgas":   dict(p="y", s="NG=F", k=1, u="₹/MMBtu", g="B", n="NYMEX Henry Hub"),
    "lng":      dict(p="y", s="JKM=F", k=1, u="₹/MMBtu", g="A", n="JKM, LNG delivered to north-east Asia"),
    "ttf":      dict(p="y", s="TTF=F", k=1, u="₹/MWh", g="A", n="Dutch TTF gas", ccy="EUR"),
    "coal":     dict(p="f", s="PCOALAUUSDM", k=1, u="₹/tonne", g="B", n="Australian thermal coal, IMF average"),
    "metcoal":  dict(p="f", s="PCOALAUUSDM", k=1, u="₹/tonne", g="C", n="Australian thermal coal, standing in for coking coal"),
    "petcoke":  dict(p="f", s="PCOALAUUSDM", k=1, u="₹/tonne", g="C", n="Australian thermal coal, standing in for petcoke"),
    # metals
    "gold":     dict(p="y", s="GC=F", k=10 / OZ, u="₹/10 g", g="A", n="COMEX gold"),
    "silver":   dict(p="y", s="SI=F", k=1000 / OZ, u="₹/kg", g="A", n="COMEX silver"),
    "platinum": dict(p="y", s="PL=F", k=10 / OZ, u="₹/10 g", g="A", n="NYMEX platinum"),
    "pallad":   dict(p="y", s="PA=F", k=10 / OZ, u="₹/10 g", g="A", n="NYMEX palladium"),
    "copper":   dict(p="y", s="HG=F", k=LB, u="₹/kg", g="B", n="COMEX copper (split from LME on 2025 US tariffs)"),
    "alum":     dict(p="y", s="ALI=F", k=1 / 1000, u="₹/kg", g="A", n="COMEX aluminium"),
    "zinc":     dict(p="f", s="PZINCUSDM", k=1 / 1000, u="₹/kg", g="A", n="LME zinc, IMF average"),
    "lead":     dict(p="f", s="PLEADUSDM", k=1 / 1000, u="₹/kg", g="A", n="LME lead, IMF average"),
    "nickel":   dict(p="f", s="PNICKUSDM", k=1 / 1000, u="₹/kg", g="A", n="LME nickel, IMF average"),
    "tin":      dict(p="f", s="PTINUSDM", k=1 / 1000, u="₹/kg", g="A", n="LME tin, IMF average"),
    "ironore":  dict(p="y", s="TIO=F", k=1, u="₹/tonne", g="B", n="Iron ore 62% Fe, China"),
    "steel":    dict(p="y", s="HRC=F", k=1 / 0.90718474, u="₹/tonne", g="C", n="US hot-rolled coil, standing in for Indian steel"),
    "hrc":      dict(p="y", s="HRC=F", k=1 / 0.90718474, u="₹/tonne", g="C", n="US hot-rolled coil"),
    # farm
    "palm":     dict(p="y", s="CPO=F", k=1, u="₹/tonne", g="B", n="Malaysian crude palm oil, CME"),
    "soyoil":   dict(p="y", s="ZL=F", k=10 * LB, u="₹/tonne", g="B", n="CBOT soybean oil"),
    "sunoil":   dict(p="f", s="PSUNOUSDM", k=1, u="₹/tonne", g="B", n="Sunflower oil, IMF average"),
    "sugar":    dict(p="y", s="SB=F", k=LB, u="₹/quintal", g="C", n="ICE raw sugar; Indian sugar is policy-priced"),
    "cotton":   dict(p="y", s="CT=F", k=3.5562 * LB, u="₹/candy", g="B", n="ICE cotton No. 2"),
    "wheat":    dict(p="y", s="ZW=F", k=1 / 27.2155, u="₹/quintal", g="C", n="CBOT wheat; Indian wheat is policy-priced"),
    "maize":    dict(p="y", s="ZC=F", k=1 / 25.4012, u="₹/quintal", g="C", n="CBOT corn"),
    "rice":     dict(p="y", s="ZR=F", k=1 / 0.45359237, u="₹/quintal", g="C", n="CBOT rough rice"),
    "coffee":   dict(p="y", s="KC=F", k=LB / 100, u="₹/kg", g="B", n="ICE arabica"),
    "cocoa":    dict(p="y", s="CC=F", k=1, u="₹/tonne", g="A", n="ICE cocoa"),
    "tea":      dict(p="f", s="PTEAUSDM", k=1 / 100, u="₹/kg", g="C", n="Tea auction average, IMF"),
    "natrub":   dict(p="f", s="PRUBBUSDM", k=LB / 100, u="₹/kg", g="B", n="Smoked-sheet rubber, IMF average"),
    # chemicals and materials: US producer price indices, no unit
    "plastics": dict(p="f", s="WPU0662", k=1, u="index", g="C", n="US plastic resin price index"),
    "pvc":      dict(p="f", s="WPU0662", k=1, u="index", g="C", n="US plastic resin price index, standing in for PVC"),
    "sbr":      dict(p="f", s="PCU325212325212", k=1, u="index", g="C", n="US synthetic rubber price index"),
    "pulp":     dict(p="f", s="WPU0911", k=1, u="index", g="C", n="US wood pulp price index"),
    "dap":      dict(p="f", s="WPU0652", k=1, u="index", g="C", n="US fertiliser materials index"),
    "ammonia":  dict(p="f", s="WPU0652", k=1, u="index", g="C", n="US fertiliser materials index"),
    "potash":   dict(p="f", s="WPU0652", k=1, u="index", g="C", n="US fertiliser materials index"),
    "sulphur":  dict(p="f", s="WPU0652", k=1, u="index", g="C", n="US fertiliser materials index"),
}
FX = {"USD": "INR=X", "EUR": "EURINR=X"}
INDEX = "^NSEI"
RATES = {"inr3m": "INDIR3TIB01STM", "usd3m": "DGS3MO"}

# The price Indian buyers actually pay: Wholesale Price Index items published monthly
# by the Office of the Economic Adviser, Ministry of Commerce and Industry.
#   new  item codes in the 2022-23 series (from April 2023); several are averaged
#   old  item names in the closed 2011-12 series, used only for history before that
# Where an item exists here it is the cost price; the world price above becomes the
# hedge instrument, and the gap between the two is the basis risk.
WPI_PAGE = "https://eaindustry.nic.in/download_data_2223.asp"
INDIA = {
    "steel": (["1314010010"], ["Hot Rolled (HR) Coils & Sheets, including Narrow Strip"], "A", "Hot-rolled steel coils and sheets"),
    "plastics": (["1310030003", "1310030004", "1310030008"], ["Polyethylene"], "A", "Polyethylene and polypropylene"),
    "pvc": (["1310030000"], ["Poly Vinyl Chloride (PVC)"], "B", "Plastics in primary form"),
    "elec": (["1203000000"], ["(C). ELECTRICITY"], "B", "Electricity, wholesale"),
    "coaldom": (["1201020200"], ["b.) Non-Coking Coal G7 to G14 [GCV 3100 Kcal/kg. to 5500 Kcal/kg.]"], "A", "Domestic thermal coal G7 to G14"),
    "petcoke": (["1202010010"], ["Petroleum Coke"], "A", "Petroleum coke"),
    "jet": (["1202010004"], ["ATF"], "A", "Aviation turbine fuel"),
    "diesel": (["1202010005"], ["HSD"], "A", "High-speed diesel"),
    "bunker": (["1202010008"], ["Furnace Oil"], "B", "Furnace oil"),
    "natgas": (["1204010002"], ["Natural Gas"], "B", "Natural gas, all domestic sources"),
    "apmgas": (["1204010002"], ["Natural Gas"], "B", "Natural gas, all domestic sources"),
    "copper": (["1314020002", "1314020003"], ["Copper metal/Copper Rings"], "A", "Copper cathode and wire bar"),
    "alum": (["1314020004"], ["Aluminium ingot"], "A", "Aluminium ingot, billet and wire bar"),
    "zinc": (["1314020007"], ["Zinc metal/zinc blocks"], "A", "Zinc metal"),
    "lead": (["1314020006"], ["Lead ingots, bars, blocks, plates"], "A", "Refined lead"),
    "gold": (["1322010002"], ["Gold & gold ornaments"], "A", "Gold bars and ornaments, duty paid"),
    "silver": (["1322010004"], ["Silver"], "A", "Silver bars and ornaments, duty paid"),
    "ironore": (["1103010005"], ["Iron Ore"], "A", "Iron ore"),
    "bauxite": (["1103010001"], ["Bauxite"], "A", "Bauxite"),
    "limestone": (["1103020002"], ["Limestone"], "A", "Limestone"),
    "cement": (["1313050003"], ["Ordinary Portland cement"], "A", "Ordinary Portland cement"),
    "ferroalloy": (["1314010004"], ["Ferromanganese"], "A", "Ferro-manganese and silico-manganese"),
    "sodaash": (["1310010016"], ["Soda ash/washing soda"], "A", "Soda ash"),
    "caustic": (["1310010015"], ["Caustic soda (sodium hydroxide)"], "A", "Caustic soda"),
    "carbonblack": (["1310010012"], ["Carbon Black"], "A", "Carbon black"),
    "sbr": (["1312020001"], ["Processed rubber"], "B", "Synthetic and processed rubber"),
    "natrub": (["1102030006"], ["Raw Rubber"], "A", "Raw natural rubber"),
    "ammonia": (["1310020009"], ["Ammonia gas"], "A", "Ammonia"),
    "dap": (["1310020006"], ["Di ammonium phosphate"], "B", "Di-ammonium phosphate"),
    "sulphur": (["1202010012"], ["Sulphuric Acid"], "B", "Sulphur (sulphuric acid before 2023)"),
    "chips": (["1316020005"], ["Electronic Printed Circuit Board (PCB)/micro circuit"], "B", "Electronic integrated circuits"),
    "poly": (["1316010002"], ["Solar power system (solar panel & attachable equipment)"], "B", "Solar cells"),
    "milk": (["1101030001"], ["Milk"], "A", "Milk"),
    "wheat": (["1101010102"], ["Wheat"], "A", "Wheat"),
    "sugar": (["1301090003"], ["Sugar"], "A", "Sugar"),
    "tea": (["1101060002"], ["Tea"], "A", "Tea"),
    "coffee": (["1101060004"], ["Coffee"], "A", "Coffee"),
    "copra": (["1102020004"], ["Copra (Coconut)"], "A", "Copra"),
    "tobacco": (["1102030005"], ["Tobacco"], "A", "Tobacco"),
    "cotton": (["1102010001"], ["Raw Cotton"], "A", "Raw cotton"),
    "palm": (["1301040007"], ["Palm Oil"], "A", "Palm oil"),
    "soyoil": (["1301040004"], ["Soyabean Oil"], "A", "Soyabean oil"),
    "sunoil": (["1301040006"], ["Sunflower Oil"], "A", "Sunflower oil"),
    "ethylene": (["1310010028"], ["Ethylene Oxide"], "B", "Ethylene oxide and intermediates"),
    "ethanol": (["1301090005"], ["Alcohols"], "B", "Ethanol"),
}
