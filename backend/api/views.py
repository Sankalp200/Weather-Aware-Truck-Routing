import json
from datetime import datetime, timezone

from django.http import JsonResponse
from django.views.decorators.csrf import csrf_exempt
from django.views.decorators.http import require_POST

from .logic import prepare_trip, score_trip
from .models import Search


def parse_point(text):
    if not text:
        return None
    lat, lon = (float(x) for x in text.split(","))
    if not (-90 <= lat <= 90 and -180 <= lon <= 180):
        raise ValueError("Invalid coordinates")
    return lat, lon


def prepare(request):
    """Step 1: routes, checkpoints, heatmap squares and the places that need weather."""
    try:
        origin = request.GET["origin"]
        destination = request.GET["destination"]
        load = float(request.GET.get("load", 0))
        step = int(request.GET.get("step", 25))
        depart_text = request.GET.get("depart")
        if depart_text:
            depart = datetime.fromisoformat(depart_text.replace("Z", "+00:00"))
        else:
            depart = datetime.now(timezone.utc)
        if step not in [10, 25, 50]:
            step = 25
        # Coordinates looked up by the browser ("lat,lon"); optional.
        a = parse_point(request.GET.get("from"))
        b = parse_point(request.GET.get("to"))
        return JsonResponse(prepare_trip(origin, destination, depart, load, step, a, b))
    except Exception as e:
        return JsonResponse({"error": str(e)}, status=400)


@csrf_exempt  # no login or cookies; the browser posts the weather it fetched
@require_POST
def score(request):
    """Step 2: the browser sends the trip back with the weather; returns the scored routes."""
    try:
        body = json.loads(request.body)
        trip = body["trip"]
        result = score_trip(trip, body["weather"])
    except Exception as e:
        return JsonResponse({"error": "Could not score the trip: " + str(e)}, status=400)

    best = result["routes"][result["best"]]
    s = best["summary"]
    search = Search.objects.create(
        origin=trip["origin"],
        destination=trip["destination"],
        depart=datetime.fromisoformat(trip["depart"]),
        load=float(trip["load"]),
        step=int(trip["step"]),
        summary={
            "routes": len(result["routes"]),
            "best": best["name"],
            "miles": s["miles"],
            "hours": s["hours"],
            "worst": s["worst"],
            "high_plus_miles": round(s["high_miles"] + s["severe_miles"] + s["no_travel_miles"], 1),
        },
    )
    result["search_id"] = search.id
    return JsonResponse(result)


def searches(request):
    """The 50 most recent searches, newest first."""
    return JsonResponse({"searches": [s.as_dict() for s in Search.objects.all()[:50]]})
