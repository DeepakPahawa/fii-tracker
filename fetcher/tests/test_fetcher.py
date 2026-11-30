"""Run from fetcher/: python3 -m unittest discover -s tests -v"""
import sys
import tempfile
import unittest
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent))

from fii_fetcher import deals as deals_mod  # noqa: E402
from fii_fetcher.deals import classify, merge_deals, parse_bhavcopy, parse_deals_csv, parse_sast  # noqa: E402
from fii_fetcher.flows import derive_fno, import_nsdl_csv, parse_fii_dii, parse_participant_oi  # noqa: E402
from fii_fetcher.nse import normalise_filings  # noqa: E402
from fii_fetcher.store import Store  # noqa: E402
from fii_fetcher.summary import _streak, build_summary  # noqa: E402
from fii_fetcher.universe import parse_index_csv  # noqa: E402
from fii_fetcher.xbrl import parse_xbrl  # noqa: E402

FIX = HERE / "fixtures"


class XbrlTests(unittest.TestCase):
    def test_fraction_scale_categories_and_no_double_count(self):
        h = parse_xbrl((FIX / "synthetic_shp_fraction.xml").read_bytes())
        self.assertEqual(h.quarter, "2026-09-30")
        self.assertEqual(h.symbol, "TESTCO")
        self.assertAlmostEqual(h.fpiCat1Pct, 20.0)  # not the diluted 19, not holder 6
        self.assertAlmostEqual(h.fpiCat2Pct, 1.5)
        self.assertAlmostEqual(h.fpiPct, 21.5)  # parent subtotal 21.5 not added again
        self.assertEqual(h.fpiShares, 215_000_000)
        self.assertEqual(h.matched["cat1"], "FPICat1")
        # DII has no subtotal here, so MF 8 + insurance 4 + banks 1 are summed.
        self.assertAlmostEqual(h.diiPct, 13.0)
        self.assertEqual(h.diiShares, 130_000_000)
        self.assertAlmostEqual(h.mfPct, 8.0)

    def test_percent_scale_legacy_rows(self):
        h = parse_xbrl((FIX / "synthetic_shp_percent_legacy.xml").read_bytes())
        self.assertEqual(h.quarter, "2019-03-31")
        self.assertIsNone(h.fpiCat1Pct)
        self.assertAlmostEqual(h.fiiPct, 1.25)
        self.assertAlmostEqual(h.fpiPct, 11.75)  # FII + uncategorised FPI
        self.assertEqual(h.fpiShares, 11_750_000)
        # Subtotal 15 is used, the 9 mutual-fund row inside it is not added again.
        self.assertAlmostEqual(h.diiPct, 15.0)
        self.assertEqual(h.diiShares, 15_000_000)
        self.assertAlmostEqual(h.mfPct, 9.0)

    def test_no_fpi_rows(self):
        xml = b'<xbrl xmlns="http://www.xbrl.org/2003/instance"><context id="a"><period><instant>2026-06-30</instant></period></context></xbrl>'
        h = parse_xbrl(xml)
        self.assertIsNone(h.fpiPct)
        self.assertIsNone(h.diiPct)
        self.assertEqual(h.quarter, "2026-06-30")


class NseTests(unittest.TestCase):
    def test_revision_replaces_original(self):
        raw = [
            {"date": "30-SEP-2026", "recordId": "1", "xbrl": "u1", "submissionDate": "15-Oct-2026", "pr_and_prgrp": "50.1", "public_val": "49.9"},
            {"date": "30-SEP-2026", "recordId": "2", "xbrl": "u2", "submissionDate": "15-Oct-2026", "revisionDate": "20-Oct-2026 10:00:00"},
            {"date": "30-JUN-2026", "recordId": "0", "xbrl": "u0", "submissionDate": "18-Jul-2026"},
            {"date": "garbage"},
        ]
        out = normalise_filings(raw)
        self.assertEqual([f["quarter"] for f in out], ["2026-09-30", "2026-06-30"])
        self.assertEqual(out[0]["recordId"], "2")
        self.assertEqual(out[0]["submittedOn"], "2026-10-20")

    def test_placeholder_xbrl_url_is_missing(self):
        # Real case (FIVESTAR 2026-03-31): NSE returned ".../xbrl/-" and fetching it 404'd.
        raw = [{"date": "31-MAR-2026", "recordId": "1", "xbrl": "https://nsearchives.nseindia.in/corporate/xbrl/-"}]
        self.assertIsNone(normalise_filings(raw)[0]["xbrlUrl"])
        self.assertIsNone(normalise_filings([{"date": "31-MAR-2026", "xbrl": "-"}])[0]["xbrlUrl"])

    def test_revision_without_xbrl_does_not_hide_original(self):
        raw = [
            {"date": "31-MAR-2026", "recordId": "1", "xbrl": "https://x/SHP_1.xml", "submissionDate": "20-Apr-2026"},
            {"date": "31-MAR-2026", "recordId": "2", "xbrl": "https://x/-", "submissionDate": "25-Apr-2026"},
        ]
        out = normalise_filings(raw)
        self.assertEqual(len(out), 1)
        self.assertEqual(out[0]["recordId"], "1")
        self.assertEqual(out[0]["xbrlUrl"], "https://x/SHP_1.xml")

    def test_fractal_mid_quarter_date_is_dropped(self):
        # Real case (FRACTAL): NSE listed 13-FEB-2026, which is not a quarter end.
        raw = [{"date": "13-FEB-2026", "recordId": "9", "xbrl": "https://x/SHP_9.xml"}]
        self.assertEqual(normalise_filings(raw), [])

    def test_off_cycle_filing_is_ignored(self):
        # Real case (ACMESOLAR): a mid-quarter pattern dated 04-JUN-2026 sat next to
        # the 30-JUN-2026 one and showed up as a second "Jun 2026".
        raw = [
            {"date": "30-JUN-2026", "recordId": "212429", "xbrl": "u3", "submissionDate": "20-Jul-2026"},
            {"date": "04-JUN-2026", "recordId": "210396", "xbrl": "u2", "submissionDate": "13-Jun-2026"},
            {"date": "31-MAR-2026", "recordId": "209825", "xbrl": "u1", "submissionDate": "20-Apr-2026"},
        ]
        out = normalise_filings(raw)
        self.assertEqual([f["quarter"] for f in out], ["2026-06-30", "2026-03-31"])


class UniverseTests(unittest.TestCase):
    def test_csv(self):
        text = "﻿Company Name,Industry,Symbol,Series,ISIN Code\nM&M Ltd.,Automobile,M&M,EQ,INE101A01026\n,,,,\n"
        rows = parse_index_csv(text)
        self.assertEqual(rows, [{"symbol": "M&M", "name": "M&M Ltd.", "industry": "Automobile", "isin": "INE101A01026"}])


def _doc(sym, pcts, shares=None):
    qs = ["2025-12-31", "2026-03-31", "2026-06-30", "2026-09-30"][-len(pcts):]
    return {
        "symbol": sym,
        "quarters": {
            q: {"fpiPct": p, "fpiShares": (shares[i] if shares else None)} for i, (q, p) in enumerate(zip(qs, pcts))
        },
    }


class SummaryTests(unittest.TestCase):
    def test_streak(self):
        s = lambda xs: [{"q": str(i), "pct": x} for i, x in enumerate(xs)]  # noqa: E731
        self.assertEqual(_streak(s([10, 11, 12, 13])), 3)
        self.assertEqual(_streak(s([13, 12, 12.5, 11])), -1)
        self.assertEqual(_streak(s([10, 10.005])), 0)
        self.assertEqual(_streak(s([10])), 0)

    def test_build(self):
        universe = [
            {"symbol": "AAA", "name": "A", "industry": "IT"},
            {"symbol": "BBB", "name": "B", "industry": "Banks"},
            {"symbol": "CCC", "name": "C", "industry": "IT"},
        ]
        holdings = [
            _doc("AAA", [10, 11, 12, 13], shares=[100, 110, 120, 130]),
            # pct up while FPI share count fell -> denominator effect (buyback)
            _doc("BBB", [20.0, 20.5], shares=[200, 190]),
            # has not filed the latest quarter yet
            _doc("CCC", [5, 4, 3]),
        ]
        holdings[2]["quarters"] = {
            "2025-12-31": {"fpiPct": 5}, "2026-03-31": {"fpiPct": 4}, "2026-06-30": {"fpiPct": 3},
        }
        s = build_summary(universe, holdings)
        self.assertEqual(s["latestQuarter"], "2026-09-30")
        self.assertEqual(s["previousQuarter"], "2026-06-30")
        rows = {r["symbol"]: r for r in s["rows"]}
        self.assertEqual(rows["AAA"]["changePp"], 1)
        self.assertEqual(rows["AAA"]["streak"], 3)
        self.assertFalse(rows["AAA"]["denominatorEffect"])
        self.assertTrue(rows["BBB"]["denominatorEffect"])
        self.assertTrue(rows["CCC"]["pending"])
        self.assertEqual(rows["CCC"]["streak"], -2)
        self.assertEqual(
            s["coverage"],
            {
                "universe": 3, "withLatest": 2, "withAny": 3, "diiWithLatest": 0, "diiWithAny": 0,
                "proWithLatest": 0, "proWithAny": 0,
            },
        )

    def test_off_cycle_quarter_in_stored_data_is_skipped(self):
        # Data fetched before the fix still holds the 2026-06-04 key; the summary must not show it.
        doc = {
            "symbol": "ACMESOLAR",
            "quarters": {
                "2026-03-31": {"fpiPct": 3.6},
                "2026-06-04": {"fpiPct": 3.93},
                "2026-06-30": {"fpiPct": 4.39},
                "2026-09-30": {"fpiPct": 6.44},
            },
        }
        s = build_summary([{"symbol": "ACMESOLAR", "name": "ACME", "industry": "Power"}], [doc])
        row = s["rows"][0]
        self.assertEqual([h["q"] for h in row["history"]], ["2026-03-31", "2026-06-30", "2026-09-30"])
        self.assertEqual(row["prevPct"], 4.39)
        self.assertEqual(s["quarters"], ["2026-03-31", "2026-06-30", "2026-09-30"])

    def test_dii_metrics_and_missing_dii(self):
        universe = [{"symbol": "AAA", "name": "A", "industry": "IT"}, {"symbol": "BBB", "name": "B", "industry": "IT"}]
        aaa = {
            "symbol": "AAA",
            "quarters": {
                "2026-06-30": {"fpiPct": 10, "diiPct": 20, "diiShares": 200},
                "2026-09-30": {"fpiPct": 11, "diiPct": 19, "diiShares": 210},
            },
        }
        bbb = {"symbol": "BBB", "quarters": {"2026-06-30": {"fpiPct": 5}, "2026-09-30": {"fpiPct": 6}}}  # old data, no DII
        s = build_summary(universe, [aaa, bbb])
        rows = {r["symbol"]: r for r in s["rows"]}
        self.assertEqual(rows["AAA"]["diiPct"], 19)
        self.assertEqual(rows["AAA"]["diiChangePp"], -1)
        self.assertEqual(rows["AAA"]["diiStreak"], -1)
        self.assertTrue(rows["AAA"]["diiDenominatorEffect"])  # % fell while DII share count rose
        self.assertEqual(rows["AAA"]["history"][-1], {"q": "2026-09-30", "fii": 11, "dii": 19, "pro": None})
        self.assertIsNone(rows["BBB"]["diiPct"])
        self.assertTrue(rows["BBB"]["diiPending"])
        self.assertEqual(s["coverage"]["diiWithAny"], 1)
        self.assertEqual(s["coverage"]["diiWithLatest"], 1)
        self.assertEqual(s["coverage"]["withAny"], 2)

    def test_promoter_metrics(self):
        # Real shape (ACMESOLAR): promoterPct sits on every quarter; the 06-04 filing is off-cycle.
        doc = {
            "symbol": "ACMESOLAR",
            "quarters": {
                "2026-03-31": {"fpiPct": 3.6, "promoterPct": 83.29},
                "2026-06-04": {"fpiPct": 3.93, "promoterPct": 71.48},
                "2026-06-30": {"fpiPct": 4.39, "promoterPct": 71.4},
                "2026-09-30": {"fpiPct": 6.44, "promoterPct": 71.4},
            },
        }
        s = build_summary([{"symbol": "ACMESOLAR", "name": "ACME", "industry": "Power"}], [doc])
        r = s["rows"][0]
        self.assertEqual(r["proPct"], 71.4)
        self.assertEqual(r["proPrevPct"], 71.4)
        self.assertEqual(r["proChangePp"], 0)
        self.assertEqual(r["proStreak"], 0)  # flat
        self.assertFalse(r["proPending"])
        self.assertEqual([h["pro"] for h in r["history"]], [83.29, 71.4, 71.4])
        self.assertEqual(s["coverage"]["proWithAny"], 1)

    def test_store_roundtrip(self):
        with tempfile.TemporaryDirectory() as d:
            st = Store(Path(d))
            st.write_holding({"symbol": "M&M", "quarters": {"2026-09-30": {"fpiPct": 1}}})
            self.assertEqual(st.read_holding("M&M")["quarters"]["2026-09-30"]["fpiPct"], 1)
            self.assertEqual(len(st.all_holdings()), 1)


OI_CSV = (
    '""Participant wise Open Interest (no. of contracts) in Equity Derivatives as on Nov 18, 2026"",,,,,,,,,,,,,,\n'
    "Client Type,Future Index Long,Future Index Short,Future Stock Long,Future Stock Short       ,Option Index Call Long,"
    "Option Index Put Long,Option Index Call Short,Option Index Put Short,Option Stock Call Long,Option Stock Put Long,"
    "Option Stock Call Short,Option Stock Put Short,Total Long Contracts      ,Total Short Contracts\n"
    "FII,65342,136012,3638688,2680461,713253,1039485,909749,665286,341036,453898,485104,360284,6251703,5236896\n"
    "DII,53094,30180,388791,4290639,5984,115329,1450,1200,16855,43367,484002,35625,623420,4843096\n"
    "TOTAL,322199,322199,7975319,7975319\n"
)


class FlowTests(unittest.TestCase):
    def test_fii_dii_cash(self):
        raw = [
            {"buyValue": "14602.25", "category": "DII", "date": "18-Nov-2026", "netValue": "-3159.9", "sellValue": "17762.15"},
            {"buyValue": "17913.16", "category": "FII/FPI", "date": "18-Nov-2026", "netValue": "5866.78", "sellValue": "12046.38"},
        ]
        out = parse_fii_dii(raw)
        self.assertEqual(list(out), ["2026-11-18"])
        self.assertAlmostEqual(out["2026-11-18"]["fii"]["net"], 5866.78)
        self.assertAlmostEqual(out["2026-11-18"]["dii"]["net"], -3159.9)

    def test_participant_oi(self):
        r = parse_participant_oi(OI_CSV)
        self.assertEqual(r["date"], "2026-11-18")
        self.assertNotIn("TOTAL", r["participants"])  # short summary row is skipped
        self.assertEqual(r["participants"]["FII"]["idxFutShort"], 136012)  # trailing-space header still matched
        self.assertEqual(r["participants"]["FII"]["totalLong"], 6251703)
        d = derive_fno(r["participants"])
        self.assertEqual(d["fiiIdxFutNet"], 65342 - 136012)
        self.assertAlmostEqual(d["fiiIdxFutLongPct"], 32.5)

    def test_participant_oi_rejects_other_files(self):
        self.assertIsNone(parse_participant_oi("<html>not found</html>"))

    def test_nsdl_csv_import(self):
        csv_text = "date,category,gross_purchases,gross_sales,net\n18-Nov-2026,Equity,1000.5,800.25,200.25\n18-Nov-2026,Debt-General,50,70,-20\n"
        out = import_nsdl_csv(csv_text)
        self.assertAlmostEqual(out["2026-11-18"]["Equity"]["net"], 200.25)
        self.assertAlmostEqual(out["2026-11-18"]["Debt-General"]["net"], -20.0)


class StockFeedTests(unittest.TestCase):
    def test_classify(self):
        self.assertEqual(classify("NORGES BANK ON ACCOUNT OF THE GOVERNMENT PENSION FUND GLOBAL"), "FII")
        self.assertEqual(classify("GOLDMAN SACHS (SINGAPORE) PTE"), "FII")
        self.assertEqual(classify("HDFC MUTUAL FUND"), "DII")
        self.assertEqual(classify("Life Insurance Corporation of India"), "DII")
        self.assertEqual(classify("RAKESH CHOPDAR"), "other")
        self.assertEqual(classify(""), "other")

    def test_deals_csv_and_merge(self):
        text = (
            "Date,Symbol,Security Name,Client Name,Buy/Sell,Quantity Traded,Trade Price / Wght. Avg. Price,Remarks\n"
            "18-NOV-2026,AZAD,Azad Engineering Limited,HDFC MUTUAL FUND,BUY,473000,2286,-\n"
            "18-NOV-2026,AZAD,Azad Engineering Limited,RAKESH CHOPDAR,SELL,3500000,2286.15,-\n"
        )
        rows = parse_deals_csv(text)
        self.assertEqual([(r["side"], r["t"], r["q"]) for r in rows], [("BUY", "DII", 473000), ("SELL", "other", 3500000)])
        self.assertEqual(rows[0]["d"], "2026-11-18")
        doc: dict = {}
        self.assertEqual(merge_deals(doc, rows, "bulk"), 2)
        self.assertEqual(merge_deals(doc, rows, "bulk"), 0)  # running twice must not duplicate

    def test_deals_csv_no_records(self):
        text = "Date,Symbol,Security Name,Client Name,Buy/Sell,Quantity Traded,Trade Price / Wght. Avg. Price\nNO RECORDS,,,,,,\n"
        self.assertEqual(parse_deals_csv(text), [])

    def test_bhavcopy(self):
        text = (
            "SYMBOL, SERIES, DATE1, PREV_CLOSE, OPEN_PRICE, HIGH_PRICE, LOW_PRICE, LAST_PRICE, CLOSE_PRICE, AVG_PRICE, TTL_TRD_QNTY, TURNOVER_LACS, NO_OF_TRADES, DELIV_QTY, DELIV_PER\n"
            "RELIANCE, EQ, 18-Nov-2026, 1, 1, 1, 1, 1, 1363.00, 1, 18228940, 1, 1, 10476168, 57.47\n"
            "21STCENMGM, BE, 18-Nov-2026, 1, 1, 1, 1, 1, 47.90, 1, 3068, 1, 44, -, -\n"
            "OTHER, EQ, 18-Nov-2026, 1, 1, 1, 1, 1, 10, 1, 100, 1, 1, -, -\n"
        )
        r = parse_bhavcopy(text, {"RELIANCE"})
        self.assertEqual(r["date"], "2026-11-18")
        self.assertEqual(r["rows"], {"RELIANCE": [18228940, 10476168, 57.47, 1363.0]})
        self.assertEqual(parse_bhavcopy("not,a,bhavcopy\n1,2,3\n"), {})

    def test_sast(self):
        raw = [
            {"application_no": "180080", "symbol": "UMIYA-MRO", "company": "UMIYA BUILDCON LIMITED", "acquirerName": "Umiya Holding Pvt Ltd",
             "promoterType": "Y", "acqSaleType": "Acquisition", "noOfShareAcq": "12000", "noOfShareAft": "7274917", "totAftShare": "38.91",
             "timestamp": "18-Nov-2026 12:10"},
            {"application_no": "9", "symbol": "ABC", "acquirerName": "HDFC Mutual Fund", "promoterType": "N", "timestamp": "17-Nov-2026 09:00"},
        ]
        out = parse_sast(raw)
        self.assertEqual([(x["t"], x["filed"]) for x in out], [("promoter", "2026-11-18"), ("DII", "2026-11-17")])
        self.assertEqual(out[0]["afterPct"], 38.91)



class EtfVolumeTests(unittest.TestCase):
    BHAV = (
        "SYMBOL, SERIES, DATE1, PREV_CLOSE, OPEN_PRICE, HIGH_PRICE, LOW_PRICE, LAST_PRICE, CLOSE_PRICE, AVG_PRICE, "
        "TTL_TRD_QNTY, TURNOVER_LACS, NO_OF_TRADES, DELIV_QTY, DELIV_PER\n"
        "GOLDBEES, EQ, 27-Nov-2026, 100, 101, 104, 100, 103, 103.7, 102, 6007000, 61900.5, 90000, 1, 1\n"
        "RELIANCE, EQ, 27-Nov-2026, 1, 1, 1, 1, 1, 1, 1, 10, 1, 1, 1, 1\n"
    )

    def test_bhavcopy_keeps_only_etfs(self):
        out = deals_mod.parse_etf_bhavcopy(self.BHAV, {"GOLDBEES"})
        self.assertEqual(out, {"date": "2026-11-27", "rows": {"GOLDBEES": [6007000, 61900.5, 103.7, 90000]}})

    def test_snapshot_value_in_crore(self):
        rows = deals_mod.parse_etf_snapshot({"data": [{"symbol": "X", "qty": "600", "trdVal": "50000000", "ltP": "1"}]})
        self.assertEqual(rows[0]["value_cr"], 5.0)

    def test_yahoo_rows_are_flagged_estimates(self):
        doc = {"chart": {"result": [{"timestamp": [1795900000], "indicators": {"quote": [{"close": [100.0], "volume": [1000]}]}}]}}
        (row,) = deals_mod.parse_yahoo_volume(doc, "X").values()
        self.assertEqual(row, [1000, 1.0, 100.0, None, 1])

if __name__ == "__main__":
    unittest.main()
