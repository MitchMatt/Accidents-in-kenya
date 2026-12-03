"""Command-line entry point: ``uv run kc --help``."""

from __future__ import annotations

import typer

app = typer.Typer(help="Kenya road-crash fatality risk toolkit.", no_args_is_help=True)


@app.command()
def train() -> None:
    """Tune, evaluate (temporal hold-out) and save the model + model card."""
    from .model import train as _train

    _train(log=typer.echo)


@app.command()
def export() -> None:
    """Write dashboard JSON (stats, hotspots, points, model card) to web/public/data."""
    from .insights import export as _export

    _export(log=typer.echo)


@app.command()
def serve(host: str = "127.0.0.1", port: int = 8000, reload: bool = False) -> None:
    """Run the FastAPI service."""
    import uvicorn

    uvicorn.run("kenya_crashes.api:app", host=host, port=port, reload=reload)


@app.command()
def all() -> None:
    """Train, then export dashboard data."""
    train()
    export()


if __name__ == "__main__":
    app()
