"""CLI and FastAPI adapters."""

import argparse
import json
from contextlib import asynccontextmanager
from pathlib import Path

from fastapi import FastAPI, HTTPException
from loguru import logger
from rich.console import Console

from engine import Engine, Fixture, config, export, utc
from evaluation import walk
from feeds import download, live_odds, match_prices


@asynccontextmanager
async def lifespan(app):
    app.state.engine = Engine(config())
    try:
        yield
    finally:
        app.state.engine.db.close()


app = FastAPI(lifespan=lifespan)


@app.post("/predict")
def predict(request: Fixture):
    try:
        return app.state.engine.report(request)
    except ValueError as exc:
        raise HTTPException(422, str(exc)) from exc


@app.get("/health")
def health():
    e = app.state.engine
    return dict(
        version=e.version,
        through=e.latest.isoformat(),
        loaded=e.loaded.isoformat(),
        teams=sorted(e.teams),
    )


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument(
        "action", choices=["fetch", "backtest", "predict", "export", "example"]
    )
    parser.add_argument("--config", default="settings.toml")
    parser.add_argument("--file", default="fixture.json")
    parser.add_argument("--output")
    parser.add_argument("--odds", action="store_true")
    args = parser.parse_args()
    cfg = config(args.config)
    if args.action == "fetch":
        return download(cfg, utc())
    e = Engine(cfg)
    try:
        if args.action == "backtest":
            result = walk(e.df, e.x, cfg, e.db, args.output or "work")
            Console().print(result["paper"])
        elif args.action == "export":
            logger.info(
                "Fixtures exported: {}",
                export(e, args.output or "work/epl.json", args.odds),
            )
        else:
            if args.action == "example":
                from datetime import timedelta

                event = Fixture(
                    home="Arsenal", away="Chelsea", kick=utc() + timedelta(days=1)
                )
                Path(args.file).write_text(event.model_dump_json(indent=2))
                return
            event = Fixture.model_validate_json(Path(args.file).read_text())
            if args.odds:
                if cfg["league"] != "E0":
                    raise ValueError("Odds adapter is for E0")
                event.prices.extend(
                    match_prices(
                        live_odds(cfg["cache"] + "/odds"),
                        event.home,
                        event.away,
                        event.kick,
                    )
                )
            report = e.report(event)
            text = json.dumps(report, indent=2, ensure_ascii=False, allow_nan=False)
            if args.output:
                Path(args.output).write_text(text)
            else:
                print(text)
    finally:
        e.db.close()


if __name__ == "__main__":
    main()
