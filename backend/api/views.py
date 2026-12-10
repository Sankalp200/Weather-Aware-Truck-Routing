from datetime import datetime, timezone

from django.http import JsonResponse

from .logic import plan_trip
from .models import Search


def plan(request):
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
        result = plan_trip(origin, destination, depart, load, step)
    except Exception as e:
        return JsonResponse({"error": str(e)}, status=400)

    best = result["routes"][result["best"]]
    s = best["summary"]
    search = Search.objects.create(
        origin=origin,
        destination=destination,
        depart=depart,
        load=load,
        step=step,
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
