from django.db import models


class Search(models.Model):
    """One route search, saved so it shows under Recent searches."""

    origin = models.CharField(max_length=200)
    destination = models.CharField(max_length=200)
    depart = models.DateTimeField()
    load = models.FloatField()
    step = models.IntegerField()
    created = models.DateTimeField(auto_now_add=True)
    # Short result: route count, recommended route, its distance, time and risk.
    summary = models.JSONField(default=dict)

    class Meta:
        ordering = ["-created"]

    def as_dict(self):
        return {
            "id": self.id,
            "origin": self.origin,
            "destination": self.destination,
            "depart": self.depart.isoformat(),
            "load": self.load,
            "step": self.step,
            "created": self.created.isoformat(),
            "summary": self.summary,
        }
